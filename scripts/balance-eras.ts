/**
 * Balance Era Manifest & Version-Invalidation CLI:
 * `check` | `record` | `status` | `history` | `valid-since`.
 */
import { execSync } from 'child_process';
import * as fs from 'fs';
import * as path from 'path';
import {
  compareSemver,
  getMinValidVersion,
  nextPatchVersion,
  semverToNumeric,
  type BalanceCategory,
  type BalanceEra,
  type BalanceEraManifest,
  type BalanceEraScope,
  type FightModeFilter,
} from '../src/analytics/balanceEras';
import {
  computeBalanceFingerprints,
  diffBalanceFingerprints,
  type BalanceFingerprintDiff,
} from '../src/analytics/balanceFingerprints';
import { mdTable, parseCliFlags } from './lib/posthogFetch';

const REPO_ROOT = path.resolve(__dirname, '..');
const MANIFEST_PATH = path.join(REPO_ROOT, 'src/analytics/balanceEras.json');
const PACKAGE_JSON_PATH = path.join(REPO_ROOT, 'package.json');

const VALID_CATEGORIES = new Set<BalanceCategory | 'all'>(['all', 'weapons', 'evolutions', 'relics', 'fighters', 'levels']);
const VALID_MODES = new Set<FightModeFilter>(['lab', 'adventure', 'spire', 'free_play', 'classic']);
const VALID_SCOPES = new Set<BalanceEraScope | 'auto'>(['auto', 'global', 'mode', 'category', 'item']);

const readManifest = (): BalanceEraManifest => JSON.parse(fs.readFileSync(MANIFEST_PATH, 'utf8'));
const writeManifest = (m: BalanceEraManifest) => fs.writeFileSync(MANIFEST_PATH, `${JSON.stringify(m, null, 2)}\n`, 'utf8');
const readPkg = (): { version: string; [k: string]: unknown } => JSON.parse(fs.readFileSync(PACKAGE_JSON_PATH, 'utf8'));

const getShortHeadSha = (): string => {
  try {
    return execSync('git rev-parse --short HEAD', { cwd: REPO_ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
  } catch {
    return 'working-tree';
  }
};

const fmtList = (label: string, items: readonly string[], limit = 12) =>
  items.length ? [`  ${label} (${items.length}): ${items.slice(0, limit).join(', ')}${items.length > limit ? ` (+${items.length - limit} more)` : ''}`] : [];

const formatDiffLines = (diff: BalanceFingerprintDiff): string[] => [
  ...fmtList('Changed engine files', diff.changedEngineFiles, Infinity),
  ...fmtList('Added engine files', diff.addedEngineFiles, Infinity),
  ...fmtList('Removed engine files', diff.removedEngineFiles, Infinity),
  ...(['weapons', 'evolutions', 'relics', 'fighters', 'levels'] as const).flatMap(cat => [
    ...fmtList(`Changed ${cat}`, diff.changedItems[cat]),
    ...fmtList(`Added ${cat}`, diff.addedItems[cat]),
    ...fmtList(`Removed ${cat}`, diff.removedItems[cat]),
  ]),
  `  Inferred scope: ${diff.inferredScope} -> ${JSON.stringify(diff.inferredInvalidation)}`,
];

export const validateManifestIntegrity = (
  manifest: BalanceEraManifest,
  pkgVersion: string,
  repoRoot: string = REPO_ROOT
): { ok: boolean; errors: string[]; diff: BalanceFingerprintDiff; counts: Record<string, number> } => {
  const errors: string[] = [];
  if (!Array.isArray(manifest.eras) || !manifest.eras.length) {
    errors.push('Manifest must contain at least one BalanceEra entry.');
  }

  const seenIds = new Set<string>();
  let prevMin: string | null = null;
  for (const era of manifest.eras ?? []) {
    if (!era.id || typeof era.id !== 'string') errors.push('Every BalanceEra must have a non-empty string id.');
    else if (seenIds.has(era.id)) errors.push(`Duplicate BalanceEra id "${era.id}".`);
    else seenIds.add(era.id);

    if (semverToNumeric(era.minVersion) === null) errors.push(`Era "${era.id}" has invalid semver minVersion "${era.minVersion}".`);
    else if (prevMin !== null && compareSemver(prevMin, era.minVersion) > 0) {
      errors.push(`Era "${era.id}" minVersion (${era.minVersion}) is older than previous era (${prevMin}).`);
    }
    prevMin = era.minVersion;
  }

  const latest = manifest.eras?.[manifest.eras.length - 1];
  if (latest) {
    if (manifest.currentEraId !== latest.id) {
      errors.push(`currentEraId ("${manifest.currentEraId}") must match latest era id ("${latest.id}").`);
    }
    if (semverToNumeric(pkgVersion) === null) errors.push(`package.json version "${pkgVersion}" is not valid semver.`);
    else if (compareSemver(latest.minVersion, pkgVersion) > 0) {
      errors.push(`Latest era ${latest.id} minVersion (${latest.minVersion}) exceeds package.json version (${pkgVersion}).`);
    }
  }

  const currentFp = computeBalanceFingerprints(repoRoot);
  const diff = diffBalanceFingerprints(manifest.fingerprints, currentFp);
  if (diff.hasChanges) {
    errors.push([
      'Unrecorded balance changes detected compared to src/analytics/balanceEras.json:',
      ...formatDiffLines(diff),
      'Run: npm run balance:era:record -- --summary "<describe balance update>" [--version X.Y.Z | --bump]',
    ].join('\n'));
  }

  const counts = {
    engineFiles: Object.keys(currentFp.engineFiles).length,
    weapons: Object.keys(currentFp.items.weapons).length,
    evolutions: Object.keys(currentFp.items.evolutions).length,
    relics: Object.keys(currentFp.items.relics).length,
    fighters: Object.keys(currentFp.items.fighters).length,
    levels: Object.keys(currentFp.items.levels).length,
  };
  return { ok: errors.length === 0, errors, diff, counts };
};

const runCheck = () => {
  const manifest = readManifest();
  const pkg = readPkg();
  const res = validateManifestIntegrity(manifest, pkg.version, REPO_ROOT);
  if (!res.ok) {
    console.error('✗ Balance Era guardrail failed:');
    for (const err of res.errors) console.error(err);
    process.exit(1);
  }
  const latest = manifest.eras[manifest.eras.length - 1];
  console.log(
    `✓ Balance Era manifest valid (${latest.id}, minVersion ${latest.minVersion}, app ${pkg.version}; ` +
      `${res.counts.engineFiles} engine hashes, ${res.counts.weapons} weapons, ${res.counts.evolutions} evolutions, ${res.counts.relics} items, ` +
      `${res.counts.fighters} fighters, ${res.counts.levels} levels)`
  );
};

const nextEraId = (eras: readonly BalanceEra[]): string =>
  `E${eras.reduce((m, e) => { const hit = /^E(\d+)$/.exec(e.id); return hit ? Math.max(m, Number.parseInt(hit[1], 10)) : m; }, -1) + 1}`;

const runRecord = (flags: Record<string, string | boolean>) => {
  const manifest = readManifest();
  const pkg = readPkg();
  const currentFp = computeBalanceFingerprints(REPO_ROOT);

  if (flags['init-fingerprints']) {
    manifest.fingerprints = currentFp;
    manifest.currentAppVersion = pkg.version;
    writeManifest(manifest);
    console.log(`✓ Initialized balance fingerprints in src/analytics/balanceEras.json for ${manifest.currentEraId} (v${pkg.version})`);
    return;
  }

  const diff = diffBalanceFingerprints(manifest.fingerprints, currentFp);
  if (!diff.hasChanges && !flags.force) {
    console.log(`No mechanical balance changes detected since ${manifest.currentEraId}. Nothing recorded.`);
    return;
  }

  const latest = manifest.eras[manifest.eras.length - 1];
  let targetVersion = pkg.version;
  if (typeof flags.version === 'string') {
    if (semverToNumeric(flags.version) === null) { console.error(`Invalid --version "${flags.version}". Expected X.Y.Z semver.`); process.exit(1); }
    targetVersion = flags.version.replace(/^v/, '');
  } else if (flags.bump) {
    targetVersion = nextPatchVersion(pkg.version);
    pkg.version = targetVersion;
    fs.writeFileSync(PACKAGE_JSON_PATH, `${JSON.stringify(pkg, null, 2)}\n`, 'utf8');
    console.log(`↑ Bumped package.json version -> ${targetVersion}`);
  }
  if (latest && compareSemver(targetVersion, latest.minVersion) < 0) {
    console.error(`Target version (${targetVersion}) is older than latest era ${latest.id} (${latest.minVersion}).`);
    process.exit(1);
  }

  const rawScope = typeof flags.scope === 'string' ? flags.scope : 'auto';
  if (!VALID_SCOPES.has(rawScope as BalanceEraScope | 'auto')) {
    console.error(`Invalid --scope "${rawScope}". Use: auto | global | mode | category | item`);
    process.exit(1);
  }
  const scope: BalanceEraScope = rawScope === 'auto' ? diff.inferredScope : (rawScope as BalanceEraScope);
  const invalidated = scope === 'global'
    ? { global: true, modes: ['lab'] as FightModeFilter[], categories: ['weapons', 'evolutions', 'relics', 'fighters', 'levels'] as BalanceCategory[] }
    : diff.inferredInvalidation;
  const summary = typeof flags.summary === 'string' && flags.summary.trim()
    ? flags.summary.trim()
    : `Balance update (${scope}: ${Object.keys(invalidated).join(', ') || 'manual'})`;

  const id = nextEraId(manifest.eras);
  manifest.eras.push({ id, minVersion: targetVersion, date: new Date().toISOString().slice(0, 10), commit: getShortHeadSha(), summary, scope, invalidated });
  manifest.currentEraId = id;
  manifest.currentAppVersion = targetVersion;
  manifest.fingerprints = currentFp;
  writeManifest(manifest);

  console.log(`✓ Recorded Balance Era ${id} (minVersion ${targetVersion}, scope: ${scope})`);
  formatDiffLines(diff).forEach(l => console.log(l));
  if (!flags.bump && typeof flags.version !== 'string' && latest && targetVersion === latest.minVersion) {
    console.log(`Note: minVersion matches previous era (${targetVersion}). When bumping package.json for release, pass --bump or --version ${nextPatchVersion(pkg.version)}.`);
  }
  console.log('Tip: Run `npm run analytics:export` to refresh docs/posthog-dashboards.json with the new version floor.');
};

const runStatus = () => {
  const manifest = readManifest();
  const pkg = readPkg();
  const diff = diffBalanceFingerprints(manifest.fingerprints, computeBalanceFingerprints(REPO_ROOT));
  const latest = manifest.eras[manifest.eras.length - 1];
  const floor = (cat: BalanceCategory | 'all', mode: FightModeFilter) => getMinValidVersion(cat, undefined, mode, manifest.eras);
  [
    `Current Balance Era : ${latest.id} (minVersion >= v${latest.minVersion}, date ${latest.date})`,
    `Summary             : ${latest.summary}`,
    `App Version         : v${pkg.version}`,
    `Summit Peak Floor   : >= v${floor('all', 'lab')}`,
    `Weapons Floor       : >= v${floor('weapons', 'lab')}`,
    `Items Floor         : >= v${floor('relics', 'lab')}`,
    `Evolutions Floor    : >= v${floor('evolutions', 'lab')}`,
    `Fighters Floor      : >= v${floor('fighters', 'lab')}`,
    `Working Tree Drift  : ${diff.hasChanges ? 'UNRECORDED CHANGES DETECTED' : 'Clean (matches manifest)'}`,
    ...(diff.hasChanges ? formatDiffLines(diff) : []),
  ].forEach(l => console.log(l));
};

const runHistory = () => {
  const rows = readManifest().eras.map(e => [e.id, `v${e.minVersion}`, e.date, e.commit, e.scope, e.summary]);
  mdTable(['Era', 'Min Version', 'Date', 'Commit', 'Scope', 'Summary'], ['l', 'l', 'l', 'l', 'l', 'l'], rows).forEach(l => console.log(l));
};

const runValidSince = (flags: Record<string, string | boolean>) => {
  const rawCat = typeof flags.category === 'string' ? flags.category : 'all';
  if (!VALID_CATEGORIES.has(rawCat as BalanceCategory | 'all')) {
    console.error(`Invalid --category "${rawCat}". Use: all | weapons | evolutions | relics | fighters | levels`);
    process.exit(1);
  }
  const rawMode = typeof flags.mode === 'string' ? flags.mode : undefined;
  if (rawMode && !VALID_MODES.has(rawMode as FightModeFilter)) {
    console.error(`Invalid --mode "${rawMode}". Use: lab (or a retired mode: adventure | spire | free_play | classic)`);
    process.exit(1);
  }
  const item = typeof flags.item === 'string' ? flags.item : undefined;
  const minVer = getMinValidVersion(rawCat as BalanceCategory | 'all', item, rawMode as FightModeFilter | undefined, readManifest().eras);
  const label = [rawCat, item ? `(${item})` : null, rawMode ? `[${rawMode}]` : null].filter(Boolean).join(' ');
  console.log(`${label}: valid since app_version >= ${minVer}`);
};

if (require.main === module) {
  const [cmd = 'status', ...rest] = process.argv.slice(2);
  const flags = parseCliFlags(rest);
  const handlers: Record<string, () => void> = {
    check: runCheck,
    record: () => runRecord(flags),
    status: runStatus,
    history: runHistory,
    'valid-since': () => runValidSince(flags),
  };
  if (!handlers[cmd]) {
    console.error(`Unknown command "${cmd}". Use: check | record | status | history | valid-since`);
    process.exit(1);
  }
  handlers[cmd]();
}
