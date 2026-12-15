import {
  COMPREHENSIVE_PRESETS,
  assembleComprehensiveReport,
  classifyEvolutionTriage,
  renderComprehensiveBalanceMarkdown,
  runStaticAudit,
  weaponEffortTier,
  type ComprehensiveEvoRow,
} from '@/adventure/balance/comprehensive';
import { ALL_ARMORY_WEAPON_IDS } from '@/adventure/data/armory';
import { WEAPON_EVOLUTIONS } from '@/adventure/data/evolutions';
import { FIGHTERS } from '@/adventure/data/fighters';

describe('Comprehensive Balance Pipeline (src/adventure/balance/comprehensive.ts)', () => {
  it('audits all 60 weapons, 180 evolutions, and 15 fighters statically', () => {
    const stat = runStaticAudit();
    expect(stat.counts.weapons).toBe(ALL_ARMORY_WEAPON_IDS.length);
    expect(stat.counts.evolutions).toBe(WEAPON_EVOLUTIONS.length);
    expect(stat.counts.fighters).toBe(FIGHTERS.length);
    expect(stat.counts.permanentEvos + stat.counts.oneShotEvos).toBe(WEAPON_EVOLUTIONS.length);
    for (const id of ALL_ARMORY_WEAPON_IDS) {
      expect([1, 2, 3]).toContain(weaponEffortTier(id));
      expect(stat.effortTierByWeapon[id]).toBe(weaponEffortTier(id));
    }
  });

  it('classifies evolution triage buckets cleanly (separating bot-blind illusions from untriggerable rules)', () => {
    const base: ComprehensiveEvoRow = {
      id: 'test:evo',
      name: 'Test Evo',
      weaponId: 'blast-powder',
      slotIndex: 0,
      lifecycle: 'permanent',
      condKind: 'color_set',
      ascensionTargetStep: 1,
      hasEvoCounterScaling: false,
      synPartner: 'flint-spark',
      needsParry: false,
      lift3TSolo: 1.3,
      lift3TSyn: 1.4,
      liftOracle: 1.8,
      lift5TAvg: 1.25,
      lift5TExp: 1.4,
      igniteRate3TSyn: 1,
      igniteRateOracle: 1,
      igniteRate5TAvg: 0.8,
      meanTrigs3TSyn: 2,
      meanTrigsOracle: 4,
      meanTrigs5TAvg: 1.5,
      maxAscensionOracle: 3,
      maxEvoCounterOracle: 4,
      set1IgniteRate3TSyn: 0,
      peakEvoMultOracle: 2.5,
      peakEvoMult3TSyn: 1.8,
      peakTotalMultOracle: 3,
      authoredRuleCount: 1,
      tagline: 'Test',
      gauntletHuman: 1.12,
      gauntletHumanTrigs: 1.5,
    };

    expect(classifyEvolutionTriage(base)).toBe('OK');
    expect(classifyEvolutionTriage({ ...base, igniteRateOracle: 0, gauntletHumanTrigs: 0 })).toBe('UNTRIGGERABLE');
    expect(classifyEvolutionTriage({ ...base, lift3TSyn: 6.2 })).toBe('RUNAWAY_OP');
    expect(classifyEvolutionTriage({ ...base, lift5TAvg: 1.0, lift3TSyn: 1.6, liftOracle: 2.4 })).toBe('BOT_OR_5T_BLIND_ILLUSION');
    expect(classifyEvolutionTriage({ ...base, lift3TSyn: 1.01, liftOracle: 1.02, lift5TAvg: 1.0, gauntletHuman: 1.0 })).toBe('GENUINELY_WEAK');
  });

  it('defines quick, standard, and deep presets with strictly increasing sample budgets', () => {
    expect(COMPREHENSIVE_PRESETS.quick.weaponSoloRuns).toBeLessThan(COMPREHENSIVE_PRESETS.standard.weaponSoloRuns);
    expect(COMPREHENSIVE_PRESETS.standard.weaponSoloRuns).toBeLessThan(COMPREHENSIVE_PRESETS.deep.weaponSoloRuns);
    expect(COMPREHENSIVE_PRESETS.quick.gauntletSeedScale).toBeLessThan(COMPREHENSIVE_PRESETS.deep.gauntletSeedScale);
  });

  it('assembles a complete report and renders markdown with baseline diff cleanly', () => {
    const stat = runStaticAudit();
    const dummyEvo: ComprehensiveEvoRow = {
      id: WEAPON_EVOLUTIONS[0].id,
      name: WEAPON_EVOLUTIONS[0].name,
      weaponId: WEAPON_EVOLUTIONS[0].weaponId,
      slotIndex: 0,
      lifecycle: 'permanent',
      condKind: WEAPON_EVOLUTIONS[0].condition.kind,
      ascensionTargetStep: 1,
      hasEvoCounterScaling: false,
      synPartner: 'flint-spark',
      needsParry: false,
      lift3TSolo: 1.3,
      lift3TSyn: 1.4,
      liftOracle: 1.6,
      lift5TAvg: 1.25,
      lift5TExp: 1.35,
      igniteRate3TSyn: 1,
      igniteRateOracle: 1,
      igniteRate5TAvg: 1,
      meanTrigs3TSyn: 2,
      meanTrigsOracle: 3,
      meanTrigs5TAvg: 2,
      maxAscensionOracle: 2,
      maxEvoCounterOracle: 3,
      set1IgniteRate3TSyn: 0,
      peakEvoMultOracle: 2,
      peakEvoMult3TSyn: 1.5,
      peakTotalMultOracle: 2,
      authoredRuleCount: 1,
      tagline: WEAPON_EVOLUTIONS[0].tagline,
    };
    const report = assembleComprehensiveReport({
      appVersion: '0.1.382',
      mode: 'quick',
      durationSec: 1.2,
      staticAudit: stat,
      weapons: [
        {
          id: 'blast-powder',
          name: 'Blast Powder',
          role: 'damage',
          effortTier: 1,
          partner: false,
          hasCompoundingGrowth: false,
          hasSoftCap: false,
          earlyLift: 1.3,
          campaignLift: 1.4,
          lateNovLift: 1.5,
          lateAvgLift: 1.6,
          lateExpLift: 1.7,
          skillLeanExpOverNov: 1.13,
          inBuildCampaign: 1.25,
          inBuildLate: 1.3,
          inBuildGeo: 1.27,
          deadShareCampaign: 0,
          deadShareLate: 0,
          baseDamageShareLate: 0.8,
          survivalLate: 1,
          traj: {
            finalDmgRatio: 1.5,
            finalMult: 1,
            maxFinalMult: 1,
            peakSetDmg: 40,
            avgSets: 20,
            avgGrowthStacks: 0,
            liftAtSet: { 3: 1.2, 8: 1.4, 15: 1.5, 25: 1.5, 40: null },
            ramp8to25: 1.07,
          },
        },
      ],
      evolutions: [dummyEvo],
      gauntlet: {
        generatedAt: new Date().toISOString(),
        durationMs: 100,
        bots: {
          average: { name: 'average' } as any,
          human: { name: 'calibrated_human' } as any,
        },
        tiers: [],
        weapons: [],
        evolutions: [],
        fighters: [
          {
            id: 'Orange Tabby',
            name: 'Orange Tabby',
            avgBotScore: 0.9,
            humanBotScore: 0.9,
            spireAvgScore: 0.9,
            spireHumanScore: 0.9,
            spireScore: 0.9,
            avgMult: 1,
            humanMult: 1,
            spireMult: 1,
            humanVsAvgRatio: 1,
            avgWinRate: 0.9,
            humanWinRate: 0.9,
            avgSurvivalRate: 1,
            humanSurvivalRate: 1,
            avgSets: 12,
            humanSets: 12,
            avgBlowoutRate: 0,
            humanBlowoutRate: 0,
            avgSet1Evos: 0,
            humanSet1Evos: 0,
            byTier: {} as any,
          },
        ],
        movers: { topHumanRisers: [], topHumanFallers: [] },
      },
      redTeam: {
        passed: true,
        violationCount: 0,
        violationsByRule: {},
        nonBaseShareViolations: [],
        spireA18Shells: [],
        runawaySearches: [],
        topEpistasisPairs: [],
        topRawPairs: [],
        bottomEpistasisPairs: [],
      },
      endlessAndAxis: {
        endlessShells: [],
        axisDecomp: [],
        rate1SpreadMaxOverMin: 10,
        rate1CapClipCount: 0,
        rate3CapClipCount: 0,
      },
    });
    const md = renderComprehensiveBalanceMarkdown(report, report);
    expect(report.health.total).toBeGreaterThanOrEqual(0);
    expect(report.health.total).toBeLessThanOrEqual(100);
    expect(md).toContain('TrioEvo Comprehensive Balance Pipeline Report');
    expect(md).toContain('Before vs. After Movers');
  });
});
