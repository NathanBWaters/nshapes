import { ALL_ARMORY_WEAPON_IDS } from '@/adventure/data/armory';
import {
  ENCOUNTER_BUCKETS,
  MARATHON_PRESETS,
  PLAYER_ARCHETYPES,
  allUnorderedWeaponPairs,
  assembleMarathonReport,
  renderMarathonMarkdown,
  runMarathonArchetypesShard,
  runMarathonCampaignShard,
  runMarathonEncountersShard,
  runMarathonEvolutionaryShard,
  runMarathonOrganicSpireShard,
  runMarathonPairsShard,
  statCi95,
  statMean,
} from '@/adventure/balance/marathon';

describe('Marathon State-of-Balance Benchmark Engine', () => {
  it('defines 8 orthogonal player archetypes, 8 real encounter buckets, and all unordered weapon pairs', () => {
    expect(PLAYER_ARCHETYPES).toHaveLength(8);
    expect(new Set(PLAYER_ARCHETYPES.map(a => a.id)).size).toBe(8);
    expect(ENCOUNTER_BUCKETS).toHaveLength(8);
    for (const b of ENCOUNTER_BUCKETS) {
      expect(b.buildLevels().length).toBeGreaterThanOrEqual(1);
    }
    const n = ALL_ARMORY_WEAPON_IDS.length;
    expect(allUnorderedWeaponPairs(99999)).toHaveLength((n * (n - 1)) / 2);
  });

  it('computes mean and 95% confidence interval half-widths accurately', () => {
    expect(statMean([2, 4, 6])).toBeCloseTo(4, 6);
    expect(statCi95([5])).toBe(0);
    expect(statCi95([1, 2, 3, 4, 5])).toBeGreaterThan(0.5);
  });

  it('runs a tiny sharded slice across M1–M6, assembles the report, and renders clean Markdown', () => {
    const miniCfg = {
      ...MARATHON_PRESETS.smoke,
      pairLimit: 2,
      pairSeeds: 1,
      evoSearchFighters: ['Orange Tabby'] as const,
      evoSearchPopulation: 4,
      evoSearchGenerations: 1,
      evoSearchSeedsPerEval: 1,
      archetypeWeaponSeeds: 1,
      archetypeEvoSeeds: 1,
      archetypeEvoLimit: 2,
      encounterWeaponSeeds: 1,
      encounterFighterSeeds: 1,
      spireA0RunsPerFighterPerBot: 1,
      spireHighAscRunsPerFighter: 0,
      spireEndlessRunsPerFighter: 0,
      campaignLevelLimit: 2,
      campaignSeedsPerLevelPerBot: 1,
    };

    const m1 = runMarathonPairsShard(miniCfg, 0, 1);
    const m2 = runMarathonEvolutionaryShard(miniCfg, 0, 1);
    const m3 = runMarathonArchetypesShard(miniCfg, 0, 28); // 2 weapons + 1 evo
    const m4 = runMarathonEncountersShard(miniCfg, 0, 28);
    const m5 = runMarathonOrganicSpireShard(miniCfg, 0, 15);
    const m6 = runMarathonCampaignShard(miniCfg, 0, 1);

    const report = assembleMarathonReport({
      appVersion: '0.1.385',
      mode: 'smoke',
      durationSec: 1.5,
      cpuWorkers: 4,
      pairShards: [m1],
      evoShards: [m2],
      archetypeShards: [m3],
      encounterShards: [m4],
      spireShards: [m5],
      campaignShards: [m6],
    });

    expect(report.totalFightsSimulated).toBeGreaterThan(20);
    expect(report.m1Pairs.totalPairsTested).toBe(2);
    expect(report.m2Evolutionary.evaluationsRun).toBeGreaterThanOrEqual(4);
    expect(report.m3Archetypes.weapons.length).toBeGreaterThanOrEqual(1);
    expect(report.m4Encounters.weapons.length).toBeGreaterThanOrEqual(1);
    expect(report.m5OrganicSpire.totalRuns).toBeGreaterThanOrEqual(1);
    expect(report.m6Campaign.totalLevels).toBe(2);

    const md = renderMarathonMarkdown(report);
    expect(md).toContain('# TrioEvo Marathon "State of Balance" Report');
    expect(md).toContain('## M1. Exhaustive Weapon Pairs Matrix');
    expect(md).toContain('## M2. Evolutionary Belt');
    expect(md).toContain('## M3. 8 Human Player Archetypes');
    expect(md).toContain('## M4. 8 Real Enemy / Hazard / Dimension / Endless Encounter Buckets');
    expect(md).toContain('## M5. Organic Starfall Summit Draft Runs');
    expect(md).toContain('## M6. Full Campaign Audit');
  }, 60_000);
});
