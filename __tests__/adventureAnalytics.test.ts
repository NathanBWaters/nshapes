/**
 * Multi-factor combo analytics, fighter synergy & uniqueness guardrails.
 *
 * Fast mode (default `npm test`): verifies analytics primitives (Ridge solver,
 * skewness, Pressure bench, Gamble clash checks, Fighter pressure equity, and
 * HTML Balance Atlas renderer).
 *
 * Full Atlas mode (`BALANCE_ATLAS=1` / `npm run balance:atlas`): sweeps all 64
 * weapons (8D behavioral uniqueness + MAP-Elites + Synergy trajectories), all
 * C(64,2) = 2,016 weapon pairs, all 192 per-weapon evolutions, all 6 fighters × 64 weapons,
 * Covering-Array endgame builds, and all 59 campaign levels, writing
 * `docs/balance-analytics.json` and `docs/balance-atlas.html`.
 */
import * as fs from 'fs';
import * as path from 'path';
import { benches, evolutionLifts, synergy } from '@/adventure/balance/lab';
import {
  measureFighterMatrix,
  measureGambleClashes,
  pressureBench,
  renderBalanceAtlasHtml,
  runFullBalanceAtlas,
  skewness,
  solveRidge,
  type FullBalanceAtlasData,
} from '@/adventure/balance/analytics';
import { ALL_ARMORY_WEAPON_IDS } from '@/adventure/data/armory';
import { WEAPON_EVOLUTIONS } from '@/adventure/data/evolutions';
import { FIGHTERS } from '@/adventure/data/fighters';
import pkg from '../package.json';

const FULL = !!process.env.BALANCE_ATLAS;
const SNAPSHOT_OUT = process.env.SNAPSHOT_OUT;
const DOCS = path.join(__dirname, '..', 'docs');

const STRUCTURAL_GAMBLE_PROBES: readonly (readonly [string, string])[] = [
  ['chain-gang', 'long-fuse'],
  ['greedy-chest', 'cursed-idol'],
  ['hot-potato', 'thorn-bush'],
  ['tar-pit', 'thorn-bush'],
  ['rust', 'greedy-chest'],
  ['ice-block', 'long-fuse'],
  ['fog-lantern', 'cursed-idol'],
  ['chain-gang', 'tar-pit'],
  ['decoy', 'twin-seed'],
  ['hot-potato', 'cursed-idol'],
  ['thorn-bush', 'long-fuse'],
  ['rust', 'ice-block'],
];

describe('analytics primitives & pressure bench', () => {
  it('solves Ridge regression accurately and computes positive skewness for pop-off tails', () => {
    const X = [
      [1, 1, 0],
      [1, 1, 1],
      [1, 0, 1],
      [1, 0, 0],
    ];
    // y = 2 + 1.5*x1 + 0.8*x2
    const y = [3.5, 4.3, 2.8, 2.0];
    const beta = solveRidge(X, y, 0.001);
    expect(beta[0]).toBeCloseTo(2.0, 2);
    expect(beta[1]).toBeCloseTo(1.5, 2);
    expect(beta[2]).toBeCloseTo(0.8, 2);

    // Right-skewed Set damage series (steady hits + one huge pop-off)
    expect(skewness([4, 5, 4, 5, 4, 5, 4, 55])).toBeGreaterThan(1.5);
  });

  it('builds a realistic World 4-5 pressure bench with Shading Surge, Set-Parry, and active hazards', () => {
    const pb = pressureBench();
    expect(pb.level.rules.shadingSurge).toBe(true);
    expect(pb.level.rules.hazards?.timeBombs).toBeDefined();
    expect(pb.level.rules.hazards?.snares).toBeDefined();
    expect(pb.level.foes[0].parry).toBeDefined();
    expect(pb.level.foes[0].parry).not.toBeNull();
    expect(pb.save.armory.length).toBe(ALL_ARMORY_WEAPON_IDS.length);
  });

  it('keeps representative per-weapon evolutions and ricochet pairs inside healthy bands', () => {
    const late = benches().late;
    const rows = evolutionLifts(late, 'average', 10, [
      'blast-powder:cluster-charge',
      'field-stone:fertile-expanse',
      'mending-charm:sanctuary-pulse',
      'twin-seed:burning-twins',
      'echo-stone:resonance-wave',
      'encore-mask:second-act',
      'understudy:dress-rehearsal',
      'wisdom-chain:compound-dividend',
    ]);
    expect(rows).toHaveLength(8);
    for (const r of rows) {
      expect({ id: r.id, ratio: r.ratio, ok: r.ratio >= 1.04 }).toEqual({ id: r.id, ratio: r.ratio, ok: true });
      expect({ id: r.id, ratio: r.ratio, ok: r.ratio <= 2.6 }).toEqual({ id: r.id, ratio: r.ratio, ok: true });
      // Post-E23 (MIN_EVOLUTION_TARGET = 3), twin-seed:burning-twins triggers slightly later on 10 seeds (~1.012 ruleLift)
      expect({ id: r.id, ruleLift: r.ruleLift, ok: r.ruleLift >= 1.005 && r.ruleLift <= 2.2 }).toEqual({
        id: r.id,
        ruleLift: r.ruleLift,
        ok: true,
      });
      expect({ id: r.id, triggers: r.triggersPerFight, ok: r.triggersPerFight >= 0.15 }).toEqual({
        id: r.id,
        triggers: r.triggersPerFight,
        ok: true,
      });
      expect({ id: r.id, deadRules: r.deadRules }).toEqual({ id: r.id, deadRules: [] });
    }
    // Chaos Shard + Understudy stays inside healthy synergy bounds
    expect(synergy(late, 'chaos-shard', 'understudy', 'average', 6)).toBeLessThan(3.5);
  });

  it('has fighter pressure equity, viable survival, and no Corgi Zoomies self-sabotage', () => {
    // Regression guard: Corgi's Zoomies redeals every 3-5 Sets; Rust & Ice Block take 7 Sets to mature
    const fm = measureFighterMatrix(6, 4);
    expect(fm.curves.map(c => c.fighter)).toEqual(FIGHTERS.map(f => f.name));
    const corgiRust = fm.cells.find(c => c.fighter === 'Corgi' && c.weaponId === 'rust')!;
    const corgiIce = fm.cells.find(c => c.fighter === 'Corgi' && c.weaponId === 'ice-block')!;
    const corgiChest = fm.cells.find(c => c.fighter === 'Corgi' && c.weaponId === 'greedy-chest')!;
    expect(corgiRust.weaponOnFighterLift).toBeGreaterThanOrEqual(1.0);
    expect(corgiIce.weaponOnFighterLift).toBeGreaterThanOrEqual(1.0);
    expect(corgiChest.weaponOnFighterLift).toBeGreaterThanOrEqual(1.0);

    // Unarmed 160★ Pressure regression guard (post-E189 no-Power baseline: Corgi ~10.3× vs Orange Tabby ~2.9× = ~3.58×;
    // full-build 5-weapon Shapley spread is ~2.19×) + survival floor for all 6 canonical fighters
    const pressLifts = fm.curves.map(c => c.pressure160Stars);
    const spread = Math.max(...pressLifts) / Math.max(0.01, Math.min(...pressLifts));
    expect(spread).toBeLessThanOrEqual(3.75);
    for (const c of fm.curves) {
      expect({ fighter: c.fighter, surv: c.pressureSurvival160, ok: c.pressureSurvival160 >= 0.3 }).toEqual({
        fighter: c.fighter,
        surv: c.pressureSurvival160,
        ok: true,
      });
    }
  }, 120_000);

  it('flags no undocumented catastrophic Gamble clashes under Pressure', () => {
    const rows = measureGambleClashes(4, FULL ? undefined : STRUCTURAL_GAMBLE_PROBES);
    const undocumentedSevere = rows.filter(
      r => !r.documented && (r.synergy < 0.7 || (r.survivalRate < 0.2 && r.survivalDelta <= -0.35))
    );
    expect(undocumentedSevere).toEqual([]);
  }, 120_000);

  it('renders offline-ready balance-atlas.html with 192 per-weapon evolutions and 6 canonical fighters', () => {
    const jsonPath = path.join(DOCS, 'balance-analytics.json');
    const htmlPath = path.join(DOCS, 'balance-atlas.html');
    const atlas: FullBalanceAtlasData = JSON.parse(fs.readFileSync(jsonPath, 'utf8'));

    expect(atlas.version).toMatch(/^\d+\.\d+\.\d+$/);
    expect(atlas.pairSuite.evolutions).toHaveLength(WEAPON_EVOLUTIONS.length);
    expect(atlas.pairSuite.evolutions.every(e => e.id.includes(':'))).toBe(true);
    expect(atlas.pairSuite.evolutions.some(e => e.id === 'field-stone:fertile-expanse')).toBe(true);
    expect(atlas.fighterSuite.curves.map(c => c.fighter)).toEqual(FIGHTERS.map(f => f.name));

    const html = renderBalanceAtlasHtml(atlas);
    expect(html).toContain(`NShapes v${atlas.version}`);
    expect(html).toContain('field-stone:fertile-expanse');
    for (const f of FIGHTERS) expect(html).toContain(f.name);
    expect(html).not.toMatch(/\b(Badger|Pelican|Arcana)\b/);

    const match = html.match(/<script id="atlas-data" type="application\/json">([\s\S]*?)<\/script>/);
    expect(match).not.toBeNull();
    const embedded = JSON.parse(match![1]);
    expect(embedded.version).toBe(atlas.version);
    expect(embedded.evolutions).toHaveLength(WEAPON_EVOLUTIONS.length);
    expect(embedded.fighters.curves.map((c: { fighter: string }) => c.fighter)).toEqual(FIGHTERS.map(f => f.name));

    if (fs.existsSync(htmlPath)) {
      const diskHtml = fs.readFileSync(htmlPath, 'utf8');
      expect(diskHtml).toContain(`NShapes v${atlas.version}`);
      expect(diskHtml).not.toMatch(/\b(Badger|Pelican|Arcana)\b/);
    }
  });
});

(FULL ? describe : describe.skip)('full balance atlas sweep', () => {
  it('sweeps every weapon, pair, evolution, fighter, covering array & campaign level', () => {
    const atlas = runFullBalanceAtlas({
      weaponRuns: 8,
      buildCount: 8,
      pairRuns: 3,
      evoRuns: 6,
      fighterRuns: 6,
      coveringPasses: 14,
      campaignRuns: 16,
    });
    const outPath = SNAPSHOT_OUT || path.join(DOCS, 'balance-analytics.json');
    fs.mkdirSync(path.dirname(outPath), { recursive: true });
    fs.writeFileSync(outPath, JSON.stringify(atlas, null, 2) + '\n');
    if (!SNAPSHOT_OUT) {
      fs.writeFileSync(path.join(DOCS, 'balance-atlas.html'), renderBalanceAtlasHtml(atlas));
    }

    const nWeapons = ALL_ARMORY_WEAPON_IDS.length;
    expect(atlas.version).toBe(pkg.version);
    expect(atlas.weaponsSuite.weapons.length).toBe(nWeapons);
    expect(atlas.pairSuite.totalPairs).toBe((nWeapons * (nWeapons - 1)) / 2);
    expect(atlas.pairSuite.evolutions.length).toBe(WEAPON_EVOLUTIONS.length);
    expect(atlas.pairSuite.evolutions.every(e => e.id.includes(':'))).toBe(true);
    expect(atlas.fighterSuite.curves.map(c => c.fighter)).toEqual(FIGHTERS.map(f => f.name));
    expect(atlas.fighterSuite.cells.length).toBe(6 * nWeapons);
    expect(atlas.campaignSuite.levels.length).toBeGreaterThanOrEqual(50);
  }, 1_800_000);
});
