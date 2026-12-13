/**
 * NShapes 1.00x+ Power Rankings CLI (`npm run balance:power`).
 * Blends simulation snapshot/analytics + optional Gauntlet & PostHog telemetry with Balance Era validity.
 */
import * as fs from 'fs';
import * as path from 'path';
import type { FullBalanceAtlasData } from '../src/adventure/balance/analytics';
import type { GauntletReport } from '../src/adventure/balance/gauntlet';
import {
  CATEGORY_LENSES, compareItems, computePowerRankings, evolutionShortSlug, findItemInReport,
  renderPowerRankCompact, renderPowerRankMarkdown,
  type EvolutionEntryMeta, type FighterEntryMeta, type PowerCategory, type PowerRankEntry, type WeaponEntryMeta,
} from '../src/adventure/balance/powerRank';
import type { Snapshot } from '../src/adventure/balance/report';
import { hasWeaponRole, WEAPON_ROLES, type WeaponRole } from '../src/adventure/data/weaponRoles';
import { BALANCE_ERA_MANIFEST, CURRENT_BALANCE_ERA, type FightModeFilter } from '../src/analytics/balanceEras';
import { analyzePostHogForBalance, type PostHogBalanceSignals } from '../src/analytics/posthogRules';
import { loadLocalEnv } from './lib/loadEnv';
import { fetchBalanceEventsFromPostHog, parseCliFlags, parsePostHogFile, resolveEraMinVersion } from './lib/posthogFetch';

const ROOT_DIR = path.resolve(__dirname, '..');
const DOCS_DIR = path.join(ROOT_DIR, 'docs');
const SNAPSHOT_PATH = path.join(DOCS_DIR, 'balance-snapshot.json');
const ANALYTICS_PATH = path.join(DOCS_DIR, 'balance-analytics.json');
const DEFAULT_GAUNTLET_PATH = path.join(DOCS_DIR, 'balance-gauntlet.json');
const OUT_MD_PATH = path.join(DOCS_DIR, 'power-rankings.md');
const OUT_JSON_PATH = path.join(DOCS_DIR, 'power-rankings.json');

interface CliArgs {
  help: boolean; categories: PowerCategory[]; categorySpecified: boolean; lens?: string; mode: FightModeFilter;
  top?: number; bottom?: number; role?: WeaponRole; item?: string; compare?: [string, string];
  posthogPath?: string; gauntletPath?: string; noGauntlet: boolean; live: boolean; soloTester: boolean;
  simulatedPosthog: boolean; includeDev: boolean; era: string; format: 'md' | 'json' | 'compact'; write: boolean;
}

const KNOWN_FLAGS = new Set([
  'help', 'category', 'lens', 'mode', 'top', 'bottom', 'role', 'item', 'compare', 'posthog',
  'gauntlet', 'no-gauntlet', 'live', 'solo-tester', 'simulated-posthog', 'include-dev', 'era', 'format', 'write',
]);
const HELP_TEXT = `NShapes Power Rankings CLI (1.00x Weakest-Anchored Multipliers)

Usage: npm run balance:power -- [options]
  --category <list>      weapons | evolutions | fighters | all (default: all)
  --lens <name>          composite, inBuild, solo, pressure, shapley, buildAround, ruleLift, weaponOutput, fullBuild, pressure160, dummy160, withWeapons90, gauntlet, gauntletHuman, gauntletSpire
  --mode <mode>          adventure (default) | spire
  --top <N> / --bottom <N>  Limit to top/bottom N per category
  --role <role>          Filter weapons (${WEAPON_ROLES.map(r => r.id).join(', ')})
  --item <id|name>       Detailed breakdown for one item
  --compare <a,b>        Head-to-head comparison in the same category
  --posthog <path>       Blend live telemetry from JSON / NDJSON / HogQL export
  --live | --solo-tester | --simulated-posthog | --include-dev
  --era <id|all>         current (${CURRENT_BALANCE_ERA.id} >= v${CURRENT_BALANCE_ERA.minVersion}), era id, or all
  --gauntlet <path> | --no-gauntlet | --format md|json|compact | --write | -h, --help`;

const CAT_ALIASES: Record<string, PowerCategory> = {
  weapon: 'weapons', weapons: 'weapons', evolution: 'evolutions', evolutions: 'evolutions',
  evo: 'evolutions', evos: 'evolutions', recipes: 'evolutions', fighter: 'fighters', fighters: 'fighters',
};

const parsePosInt = (val: string | boolean | undefined, flag: string): number => {
  const n = Number(val);
  if (typeof val !== 'string' || !Number.isInteger(n) || n <= 0) throw new Error(`${flag} requires a positive integer (got "${String(val ?? '')}")`);
  return n;
};

const parseCategories = (raw: string): PowerCategory[] => {
  const tokens = raw.split(',').map(s => s.trim().toLowerCase()).filter(Boolean);
  if (tokens.includes('all')) return ['weapons', 'evolutions', 'fighters'];
  const out: PowerCategory[] = [];
  for (const t of tokens) {
    const mapped = CAT_ALIASES[t];
    if (!mapped) throw new Error(`Unknown --category "${t}". Expected weapons, evolutions, fighters, or all.`);
    if (!out.includes(mapped)) out.push(mapped);
  }
  if (!out.length) throw new Error('--category requires at least one category.');
  return out;
};

const parseArgs = (argv: readonly string[]): CliArgs => {
  const flags = parseCliFlags(argv);
  for (const k of Object.keys(flags)) if (!KNOWN_FLAGS.has(k)) throw new Error(`Unknown argument "--${k}". Run with --help for usage.`);
  const reqStr = (k: string) => {
    if (flags[k] === undefined) return undefined;
    if (typeof flags[k] !== 'string') throw new Error(`Missing value after --${k}`);
    return flags[k] as string;
  };
  const modeRaw = (reqStr('mode') ?? 'adventure').toLowerCase();
  if (!['adventure', 'spire', 'free_play', 'classic'].includes(modeRaw)) throw new Error(`Invalid --mode "${modeRaw}". Expected adventure or spire.`);
  const roleRaw = reqStr('role')?.toLowerCase();
  if (roleRaw && !WEAPON_ROLES.some(x => x.id === roleRaw) && !hasWeaponRole(roleRaw)) {
    throw new Error(`Unknown --role "${roleRaw}". Valid roles: ${WEAPON_ROLES.map(x => x.id).join(', ')}`);
  }
  const cmpRaw = reqStr('compare');
  const compare = cmpRaw ? (() => {
    const p = cmpRaw.split(',').map(s => s.trim()).filter(Boolean);
    if (p.length !== 2) throw new Error('--compare requires two comma-separated item IDs/names, e.g. --compare blast-powder,chrono-shard');
    return [p[0], p[1]] as [string, string];
  })() : undefined;
  const fmtRaw = (reqStr('format') ?? 'md').toLowerCase();
  if (fmtRaw !== 'md' && fmtRaw !== 'json' && fmtRaw !== 'compact') throw new Error(`Invalid --format "${fmtRaw}". Expected md, json, or compact.`);
  const catRaw = reqStr('category');
  return {
    help: Boolean(flags.help), categories: catRaw ? parseCategories(catRaw) : ['weapons', 'evolutions', 'fighters'],
    categorySpecified: Boolean(catRaw), lens: reqStr('lens'), mode: modeRaw as FightModeFilter,
    top: flags.top !== undefined ? parsePosInt(flags.top, '--top') : undefined,
    bottom: flags.bottom !== undefined ? parsePosInt(flags.bottom, '--bottom') : undefined,
    role: roleRaw as WeaponRole | undefined, item: reqStr('item'), compare,
    posthogPath: reqStr('posthog'), gauntletPath: reqStr('gauntlet'),
    noGauntlet: Boolean(flags['no-gauntlet']), live: Boolean(flags.live), soloTester: Boolean(flags['solo-tester']),
    simulatedPosthog: Boolean(flags['simulated-posthog']), includeDev: Boolean(flags['include-dev']),
    era: reqStr('era') ?? 'current', format: fmtRaw, write: Boolean(flags.write),
  };
};

const formatSingleItemDetail = (e: PowerRankEntry): string => {
  const lines = [
    `# ${e.name} (\`${e.id}\`) — ${e.category.toUpperCase()} #${e.rank}`, '',
    `- **Primary Power Multiplier:** **${e.powerMult.toFixed(2)}×** (weakest in category = 1.00×; raw blended index \`×${e.rawBlendedIndex.toFixed(3)}\`)`,
    ...(e.addedMult !== null ? [`- **Added-Power Multiplier:** **${e.addedMult.toFixed(2)}×** (marginal log-lift over bare baseline)`] : []),
    `- **Simulation Multiplier:** ${e.simMult.toFixed(2)}× (raw composite index \`×${e.rawSimIndex.toFixed(3)}\`)`,
    e.fights > 0
      ? `- **PostHog Live Telemetry:** live=${e.liveMult?.toFixed(2) ?? '—'}×${e.ciLow !== null && e.ciHigh !== null ? ` (95% CI: ${e.ciLow.toFixed(2)}–${e.ciHigh.toFixed(2)}×)` : ''} | weight=${Math.round(e.liveWeight * 100)}%${e.koRate != null ? ` | ko=${Math.round(e.koRate * 100)}%` : ''}${e.timeoutRate != null ? ` | 1★timeout=${Math.round(e.timeoutRate * 100)}%` : ''} | fights=${e.fights} (n_eff=${e.effectiveN}, players=${e.uniquePlayers}, tier=\`${e.credibility}\`, validSince=\`v${e.validSince ?? 'n/a'}\`)`
      : `- **PostHog Live Telemetry:** sim-only (validSince \`v${e.validSince ?? 'n/a'}\`)`,
    `- **Sub-Lenses (1.00× anchored):** ${Object.entries(e.subLenses).map(([k, v]) => `${k}=${v.toFixed(2)}×`).join(' | ')}`,
  ];
  if (e.meta.kind === 'weapons') {
    const m = e.meta as WeaponEntryMeta;
    lines.push(`- **Weapon Profile:** role=\`${m.role}\`${m.partner ? ' (partner-only)' : ''} | inBuild=×${m.inBuildLift.toFixed(2)} | early=×${m.soloEarly.toFixed(2)} | campaign=×${m.soloCampaign.toFixed(2)} | late(nov/avg/exp)=×${m.soloLateNovice.toFixed(2)}/×${m.soloLateAvg.toFixed(2)}/×${m.soloLateExpert.toFixed(2)} | pressure=×${m.pressureAvg.toFixed(2)} | shapley=×${m.shapleyMult.toFixed(2)} | baseShare=${Math.round(m.baseDamageShare * 100)}%`);
  } else if (e.meta.kind === 'evolutions') {
    const m = e.meta as EvolutionEntryMeta;
    const slug = evolutionShortSlug(e.id);
    lines.push(`- **Evolution Profile:** weapon=\`${m.weaponId}\` (Slot ${(['A', 'B', 'C'] as const)[m.variantIndex] ?? 'A'}, #${m.withinWeaponRank}/3)${slug ? ` | slug=\`${slug}\`` : ''} | cond=\`${m.conditionType}\` | cleanTotal=×${m.cleanTotalLift.toFixed(2)} (raw ×${m.rawTotalLift.toFixed(2)}) | ruleLift=×${m.ruleLift.toFixed(2)} | weaponOutput=×${m.weaponOutputLift.toFixed(2)} | buildAround=${m.buildAroundMult.toFixed(2)}× | triggers=${m.triggersPerFight.toFixed(1)}/fight`);
  } else if (e.meta.kind === 'fighters') {
    const m = e.meta as FighterEntryMeta;
    lines.push(`- **Fighter Profile:** passives=\`${m.passives.join(', ')}\` | dummy(0/60/160★)=×${m.dummy0Stars.toFixed(2)}/×${m.dummy60Stars.toFixed(2)}/×${m.dummy160Stars.toFixed(2)} | pressure(0/60/160★)=×${m.pressure0Stars.toFixed(2)}/×${m.pressure60Stars.toFixed(2)}/×${m.pressure160Stars.toFixed(2)} (surv ${Math.round(m.pressureSurvival160 * 100)}%) | 90★+wep=×${m.withWeapons90Mean.toFixed(2)} | shapley=×${m.shapleyMult.toFixed(3)}`);
  }
  if (e.alerts.length) lines.push('- **Alerts:**', ...e.alerts.map(a => `  - \`${a.kind}\`: ${a.detail}`));
  return lines.join('\n') + '\n';
};

/** Deterministic Node-safe simulated PostHog cohort for `--simulated-posthog`. */
const buildSimulatedPostHogCohort = (analytics: FullBalanceAtlasData, mode: FightModeFilter): Record<string, unknown>[] => {
  let state = 20261121 >>> 0;
  const rng = () => { state = (state + 0x6d2b79f5) >>> 0; let t = Math.imul(state ^ (state >>> 15), 1 | state); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const pick = <T,>(arr: readonly T[]): T => arr[Math.floor(rng() * arr.length)];
  const weapons = analytics.weaponsSuite.weapons.map(w => w.id);
  const ps = analytics.pairSuite as unknown as { evolutions?: readonly { id: string; weaponId?: string }[]; recipes?: readonly { id: string }[] };
  const evoPool = ps.evolutions?.length ? ps.evolutions : (ps.recipes ?? []).slice(0, 24).map(r => ({ id: r.id, weaponId: undefined }));
  const evosByWeapon = new Map<string, string[]>();
  for (const ev of evoPool) if (ev.weaponId) evosByWeapon.set(ev.weaponId, [...(evosByWeapon.get(ev.weaponId) ?? []), ev.id]);
  const fighters = analytics.fighterSuite.curves.map(f => f.fighter);
  const levels = analytics.campaignSuite.levels.filter(l => l.id !== '1-1').slice(0, 24);
  const curVer = BALANCE_ERA_MANIFEST.currentAppVersion;
  const events: Record<string, unknown>[] = [];
  const pushEvt = (event: string, distinct_id: string, ts: number, properties: Record<string, unknown>) =>
    events.push({ event, distinct_id, timestamp: new Date(ts).toISOString(), properties });

  for (let i = 0; i < 25; i++) pushEvt('fight_ended', `stale-player-${i % 8}`, Date.UTC(2026, 10, 18, 12, i), {
    fight_id: `stale-${i}`, app_version: '0.1.158', env: 'prod', mode, level_id: levels[i % levels.length].id, world: levels[i % levels.length].world,
    fighter: fighters[i % fighters.length], outcome: 'won', sets: 14, duration_ms: 95_000, dpm: 420, weapons: [weapons[i % weapons.length], weapons[(i + 7) % weapons.length]],
  });
  for (let i = 0; i < 10; i++) pushEvt('fight_ended', `hygiene-player-${i}`, Date.UTC(2026, 10, 21, 12, i), {
    fight_id: `hyg-${i}`, app_version: curVer, env: i < 4 ? 'dev' : 'prod', mode, practice: i === 4 || i === 5,
    level_id: levels[i % levels.length].id, world: levels[i % levels.length].world, fighter: fighters[i % fighters.length],
    outcome: 'won', sets: i >= 8 ? 1 : 12, duration_ms: i >= 8 ? 4000 : 80_000, dpm: 300, weapons: [weapons[0], weapons[1]], fun_tags: i === 6 || i === 7 ? ['bug_in_game'] : [],
  });
  for (let i = 0; i < 360; i++) {
    const pid = `sim-player-${String((i % 40) + 1).padStart(3, '0')}`, lvl = levels[Math.floor(rng() * levels.length)], fighter = pick(fighters);
    const chosen = new Set<string>(); while (chosen.size < 4) chosen.add(pick(weapons));
    const held = [...chosen];
    const equippedEvos = held.flatMap(w => { const c = evosByWeapon.get(w); return c?.length && rng() < 0.7 ? [pick(c)] : []; });
    const forged = equippedEvos.length ? equippedEvos.filter(() => rng() < 0.55) : evoPool.length && rng() < 0.45 ? [pick(evoPool).id] : [];
    let logit = (lvl.investedWinRate - 0.5) * 2.2, logDpm = Math.log(280 + lvl.world * 120);
    if (held.includes('revenge-linker')) { logit += 0.65; logDpm += 0.25; }
    if (held.includes('chain-gang')) { logit -= 0.55; logDpm -= 0.22; }
    if (fighter === 'Axolotl') logit += 0.35;
    const won = rng() < 1 / (1 + Math.exp(-logit)), dpm = Math.round(Math.exp(logDpm + (rng() - 0.5) * 0.35)), fightId = `sim-cur-${i + 1}`;
    const funRating = rng() < 0.65 ? (rng() < (won ? 0.84 : 0.42) ? 'up' : 'down') : null;
    const funTags = funRating === 'up' ? ['satisfying_combos'] : funRating === 'down' ? ['too_slow'] : [];
    pushEvt('fight_ended', pid, Date.UTC(2026, 10, 21, 17, 0, i), {
      fight_id: fightId, app_version: curVer, env: 'prod', mode, level_id: lvl.id, level_order: levels.indexOf(lvl) + 1, world: lvl.world, boss: lvl.kind === 'boss',
      practice: false, fighter, outcome: won ? 'won' : 'lost', sets: 10 + Math.floor(rng() * 18), duration_ms: 45_000 + Math.floor(rng() * 115_000),
      damage: Math.round((dpm * 90) / 60), dpm, mistakes: Math.floor(rng() * 3), helped_sets: 0, evolutions: forged.length, evolutions_forged: forged,
      equipped_evolutions: equippedEvos, weapon_evos_triggered: forged.length, peak_base_damage: Math.round(18 + lvl.world * 12 + rng() * 35),
      synergy_score_total: Math.round(held.length * 1.5 + rng() * 6), weapons: held, weapons_offered: [held[0], pick(weapons), pick(weapons)],
      weapons_picked: [held[0]], weapons_bought: [], fun_rating: i % 12 === 0 ? null : funRating, fun_tags: funTags,
    });
    if (i % 12 === 0 && funRating) pushEvt('fight_rated', pid, Date.UTC(2026, 10, 21, 17, 30, i), { fight_id: fightId, app_version: curVer, env: 'prod', fun_rating: funRating, fun_tags: funTags });
  }
  return events;
};

async function loadPostHogSignals(args: CliArgs, analytics: FullBalanceAtlasData): Promise<PostHogBalanceSignals | null> {
  let rawEvents: Record<string, unknown>[] | null = null;
  if (args.posthogPath) rawEvents = parsePostHogFile(args.posthogPath);
  else if (args.simulatedPosthog) rawEvents = buildSimulatedPostHogCohort(analytics, args.mode);
  else if (args.live) {
    const apiKey = process.env.POSTHOG_PERSONAL_API_KEY?.trim();
    if (!apiKey) {
      console.error('[balance:power] POSTHOG_PERSONAL_API_KEY is not set — falling back cleanly to simulation-only rankings.\nTo blend live PostHog data, run: POSTHOG_PERSONAL_API_KEY=phx_... npm run balance:power -- --live');
      return null;
    }
    rawEvents = await fetchBalanceEventsFromPostHog({ apiKey, minVersion: resolveEraMinVersion(args.era, args.mode), includeDev: args.includeDev, mode: args.mode });
  }
  if (!rawEvents) return null;
  const signals = analyzePostHogForBalance(rawEvents, { mode: args.mode, includeDev: args.includeDev, eraId: args.era, soloTester: args.soloTester });
  if (signals.audit.kept === 0 && args.era === 'current') {
    console.error(`[balance:power] 0 fights kept under current era ${CURRENT_BALANCE_ERA.id} (>= v${CURRENT_BALANCE_ERA.minVersion}). Tip: re-run with \`--era E7 --solo-tester\` or \`--era all --solo-tester\`.`);
  }
  return signals;
}

const loadOptionalGauntlet = (args: CliArgs): GauntletReport | null => {
  if (args.noGauntlet) return null;
  const target = args.gauntletPath ? path.resolve(args.gauntletPath) : DEFAULT_GAUNTLET_PATH;
  if (!fs.existsSync(target)) { if (args.gauntletPath) throw new Error(`Gauntlet file not found: ${target}`); return null; }
  return JSON.parse(fs.readFileSync(target, 'utf8')) as GauntletReport;
};

async function main() {
  loadLocalEnv(ROOT_DIR);
  const args = parseArgs(process.argv.slice(2));
  if (args.help) { console.log(HELP_TEXT); return; }

  const snapshot: Snapshot = JSON.parse(fs.readFileSync(SNAPSHOT_PATH, 'utf8'));
  const analytics: FullBalanceAtlasData = JSON.parse(fs.readFileSync(ANALYTICS_PATH, 'utf8'));
  const gauntlet = loadOptionalGauntlet(args);
  const posthog = await loadPostHogSignals(args, analytics);

  const lenses: Partial<Record<PowerCategory, string>> = {};
  if (args.lens) {
    const isGauntletAlias = ['gauntlet', 'gauntlethuman', 'gauntlet-human', 'gauntletspire', 'gauntlet-spire', 'human'].includes(args.lens.toLowerCase());
    for (const c of args.categories) if (CATEGORY_LENSES[c].includes(args.lens) || isGauntletAlias || args.categories.length === 1) lenses[c] = args.lens;
  }

  const report = computePowerRankings({ snapshot, analytics, posthog, gauntlet, lenses, mode: args.mode, soloTester: args.soloTester });
  if (args.write) {
    fs.mkdirSync(DOCS_DIR, { recursive: true });
    fs.writeFileSync(OUT_MD_PATH, renderPowerRankMarkdown(report, { categories: ['weapons', 'evolutions', 'fighters'], includeAllEvolutions: true, includeMethodology: true }), 'utf8');
    fs.writeFileSync(OUT_JSON_PATH, `${JSON.stringify(report, null, 2)}\n`, 'utf8');
    console.log(`Wrote ${path.relative(ROOT_DIR, OUT_MD_PATH)} & ${path.relative(ROOT_DIR, OUT_JSON_PATH)} (era=${report.currentEraId}, live=${report.hasLiveData ? 'blended' : 'sim-only'})`);
    return;
  }
  if (args.item) {
    const scope = args.categorySpecified && args.categories.length === 1 ? args.categories[0] : undefined;
    const found = findItemInReport(report, args.item, scope);
    if (!found) {
      const hint = !analytics.pairSuite.evolutions?.length ? ` (Note: docs/balance-analytics.json is on legacy schema v${analytics.version}; run \`npm run balance:atlas\`.)` : '';
      console.error(`Item "${args.item}" not found in ${scope ?? 'weapons, evolutions, or fighters'}.${hint}`);
      process.exit(1);
    }
    if (args.format !== 'json') report.alerts.filter(x => x.kind === 'STALE_DATA' || x.kind === 'ABSOLUTE_COLLAPSE').forEach(a => console.error(`[balance:power] ${a.kind}: ${a.detail}`));
    console.log(args.format === 'json' ? JSON.stringify(found, null, 2) : formatSingleItemDetail(found));
    return;
  }
  if (args.compare) {
    const cmp = compareItems(report, args.compare[0], args.compare[1]);
    if (!cmp) { console.error(`Could not compare "${args.compare[0]}" vs "${args.compare[1]}" (must exist in the same category).`); process.exit(1); }
    if (args.format === 'json') { console.log(JSON.stringify(cmp, null, 2)); return; }
    console.log([
      `# Compare (${cmp.category.toUpperCase()}): ${cmp.a.name} vs ${cmp.b.name}`, '',
      `- **${cmp.a.name}** (#${cmp.a.rank}): **${cmp.a.powerMult.toFixed(2)}×**${cmp.a.addedMult ? ` (added ${cmp.a.addedMult.toFixed(2)}×)` : ''}`,
      `- **${cmp.b.name}** (#${cmp.b.rank}): **${cmp.b.powerMult.toFixed(2)}×**${cmp.b.addedMult ? ` (added ${cmp.b.addedMult.toFixed(2)}×)` : ''}`,
      `- **Head-to-head ratio:** ${cmp.a.name} is **${cmp.ratioAOverB.toFixed(2)}×** of ${cmp.b.name} (rank delta: ${cmp.rankDelta >= 0 ? `+${cmp.rankDelta}` : cmp.rankDelta})`,
      `- **Sub-lens ratios (${cmp.a.id} ÷ ${cmp.b.id}):** ${Object.entries(cmp.subLensRatios).map(([k, v]) => `${k}=${v.toFixed(2)}×`).join(' | ')}`,
    ].join('\n'));
    return;
  }
  if (args.format === 'json') { console.log(JSON.stringify(report, null, 2)); return; }
  const opts = { categories: args.categories, top: args.top, bottom: args.bottom, role: args.role };
  console.log(args.format === 'compact' ? renderPowerRankCompact(report, opts) : renderPowerRankMarkdown(report, { ...opts, includeAllEvolutions: !args.top && !args.bottom, includeMethodology: !args.top && !args.bottom }));
}

main().catch(err => { console.error(err instanceof Error ? err.message : String(err)); process.exit(1); });
