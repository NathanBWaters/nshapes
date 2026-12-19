#!/usr/bin/env node
'use strict';

/**
 * Safely fast-forwards the shared primary `main` checkout to `origin/main` when
 * clean and non-diverged, using an atomic lock directory inside the shared Git
 * common dir so parallel agents never race on `.git/index.lock`.
 *
 * Used in three places:
 *   1. Antigravity `SessionStart` hook (`node ../scripts/sync-main-checkout.js --hook`)
 *   2. Automatically from `scripts/agy-ci-hook.js` after a successful `git push`
 *   3. Manually via `npm run sync:main`
 */

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const DEFAULT_REPO_ROOT = process.env.TRIOEVO_REPO_ROOT || process.env.NSHAPES_REPO_ROOT || path.resolve(__dirname, '..');
const LOCK_DIR_NAME = 'trioevo-main-sync.lock';
const STALE_LOCK_MS = 60_000;
const DEFAULT_FETCH_TIMEOUT_MS = 8_000;
// Authoritative Git in-progress operation markers (matches `git status` / `__git_ps1`;
// intentionally omits standalone `REBASE_HEAD` which Git can leave behind as an orphan).
const GIT_IN_PROGRESS_MARKERS = [
  'index.lock',
  'MERGE_HEAD',
  'CHERRY_PICK_HEAD',
  'REVERT_HEAD',
  'BISECT_LOG',
  'rebase-merge',
  'rebase-apply',
];

const INHERITED_GIT_ENV_KEYS = [
  'GIT_DIR',
  'GIT_WORK_TREE',
  'GIT_INDEX_FILE',
  'GIT_COMMON_DIR',
  'GIT_OBJECT_DIRECTORY',
  'GIT_ALTERNATE_OBJECT_DIRECTORIES',
  'GIT_PREFIX',
  'GIT_SUPER_PREFIX',
];

function buildCleanGitEnv() {
  const env = { ...process.env };
  for (const key of INHERITED_GIT_ENV_KEYS) {
    delete env[key];
  }
  return env;
}

function gitExec(cwd, args, timeoutMs = 5_000) {
  return execFileSync('git', args, {
    cwd,
    encoding: 'utf8',
    timeout: timeoutMs,
    env: buildCleanGitEnv(),
    stdio: ['ignore', 'pipe', 'pipe'],
  });
}

function safeRealpath(dirPath) {
  try {
    return fs.realpathSync(path.resolve(dirPath));
  } catch {
    return path.resolve(dirPath);
  }
}

function hashFileIfExists(filePath) {
  try {
    if (!fs.existsSync(filePath)) return null;
    const buf = fs.readFileSync(filePath);
    return crypto.createHash('sha256').update(buf).digest('hex');
  } catch {
    return null;
  }
}

function readPackageVersion(repoRoot) {
  try {
    const pkgPath = path.join(repoRoot, 'package.json');
    if (!fs.existsSync(pkgPath)) return null;
    const parsed = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
    return typeof parsed.version === 'string' ? parsed.version : null;
  } catch {
    return null;
  }
}

function parseWorktreeListPorcelain(raw) {
  const entries = [];
  let current = null;
  for (const line of String(raw || '').split(/\r?\n/)) {
    if (!line.trim()) {
      if (current && current.path) entries.push(current);
      current = null;
      continue;
    }
    if (line.startsWith('worktree ')) {
      if (current && current.path) entries.push(current);
      current = { path: line.slice('worktree '.length).trim(), branch: null, bare: false };
    } else if (current && line.startsWith('branch ')) {
      current.branch = line.slice('branch '.length).trim();
    } else if (current && line === 'bare') {
      current.bare = true;
    }
  }
  if (current && current.path) entries.push(current);
  return entries;
}

function parseAheadBehind(raw) {
  const parts = String(raw || '').trim().split(/\s+/);
  const ahead = Number.parseInt(parts[0], 10);
  const behind = Number.parseInt(parts[1], 10);
  return {
    ahead: Number.isFinite(ahead) ? ahead : 0,
    behind: Number.isFinite(behind) ? behind : 0,
  };
}

function resolveCheckoutContext(startCwd, execGit = gitExec) {
  const cwd = safeRealpath(startCwd || DEFAULT_REPO_ROOT);
  const callerRoot = safeRealpath(execGit(cwd, ['rev-parse', '--show-toplevel']).trim());
  const gitCommonDirRaw = execGit(callerRoot, ['rev-parse', '--git-common-dir']).trim();
  const gitCommonDir = safeRealpath(path.resolve(callerRoot, gitCommonDirRaw));
  const worktrees = parseWorktreeListPorcelain(execGit(callerRoot, ['worktree', 'list', '--porcelain']));
  const primaryEntry = worktrees.find((w) => !w.bare) || worktrees[0];
  const mainRoot = primaryEntry ? safeRealpath(primaryEntry.path) : callerRoot;
  return {
    callerRoot,
    mainRoot,
    gitCommonDir,
    isCallerLinkedWorktree: callerRoot !== mainRoot,
  };
}

function acquireSyncLock(gitCommonDir, nowFn = () => Date.now()) {
  const lockDir = path.join(gitCommonDir, LOCK_DIR_NAME);
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      fs.mkdirSync(lockDir);
      try {
        fs.writeFileSync(
          path.join(lockDir, 'owner.json'),
          JSON.stringify({ pid: process.pid, startedAtMs: nowFn() }) + '\n',
          'utf8'
        );
      } catch {
        // Lock directory itself already enforces mutual exclusion
      }
      return {
        acquired: true,
        release: () => {
          try {
            fs.rmSync(lockDir, { recursive: true, force: true });
          } catch {
            // Best-effort cleanup
          }
        },
      };
    } catch (err) {
      if (!err || err.code !== 'EEXIST') {
        return { acquired: false, release: () => {} };
      }
      // Reclaim stale lock left behind by a crashed process
      try {
        let lockTimeMs = fs.statSync(lockDir).mtimeMs;
        const ownerPath = path.join(lockDir, 'owner.json');
        if (fs.existsSync(ownerPath)) {
          const parsed = JSON.parse(fs.readFileSync(ownerPath, 'utf8'));
          if (parsed && Number.isFinite(parsed.startedAtMs)) {
            lockTimeMs = parsed.startedAtMs;
          }
        }
        if (nowFn() - lockTimeMs > STALE_LOCK_MS) {
          fs.rmSync(lockDir, { recursive: true, force: true });
          continue;
        }
      } catch {
        // If another process just removed it, retry once
        continue;
      }
      return { acquired: false, release: () => {} };
    }
  }
  return { acquired: false, release: () => {} };
}

function findBusyGitMarker(gitCommonDir) {
  for (const marker of GIT_IN_PROGRESS_MARKERS) {
    if (fs.existsSync(path.join(gitCommonDir, marker))) {
      return marker;
    }
  }
  return null;
}

function getBranchShort(dir, execGit = gitExec) {
  try {
    return execGit(dir, ['symbolic-ref', '--quiet', '--short', 'HEAD']).trim();
  } catch {
    return null;
  }
}

function inspectWorktreeAgainstOriginMain(dir, execGit = gitExec) {
  try {
    const branch = getBranchShort(dir, execGit);
    const { ahead, behind } = parseAheadBehind(execGit(dir, ['rev-list', '--left-right', '--count', 'HEAD...origin/main']));
    const dirty = execGit(dir, ['status', '--porcelain', '--untracked-files=no']).trim().length > 0;
    const headSha = execGit(dir, ['rev-parse', 'HEAD']).trim();
    return { path: dir, branch, ahead, behind, dirty, headSha };
  } catch {
    return null;
  }
}

function syncMainCheckout(options = {}, overrides = {}) {
  const execGit = overrides.execGit || gitExec;
  const nowFn = overrides.now || (() => Date.now());
  const shouldFetch = options.fetch !== false;
  const fetchTimeoutMs = Number.isFinite(options.fetchTimeoutMs) ? options.fetchTimeoutMs : DEFAULT_FETCH_TIMEOUT_MS;
  const startCwd = options.cwd || DEFAULT_REPO_ROOT;

  let ctx;
  try {
    ctx = resolveCheckoutContext(startCwd, execGit);
  } catch (err) {
    return {
      status: 'not_git_repo',
      error: err && err.message ? err.message : String(err),
    };
  }

  const lock = acquireSyncLock(ctx.gitCommonDir, nowFn);
  if (!lock.acquired) {
    return {
      status: 'locked',
      mainRoot: ctx.mainRoot,
      callerRoot: ctx.callerRoot,
      isCallerLinkedWorktree: ctx.isCallerLinkedWorktree,
    };
  }

  try {
    let fetchError = null;
    if (shouldFetch) {
      try {
        execGit(ctx.mainRoot, ['fetch', '--quiet', 'origin', 'main'], fetchTimeoutMs);
      } catch (err) {
        fetchError = err && err.message ? err.message : String(err);
      }
    }

    let originSha = null;
    try {
      originSha = execGit(ctx.mainRoot, ['rev-parse', 'origin/main']).trim();
    } catch (err) {
      return {
        status: 'no_origin_main',
        mainRoot: ctx.mainRoot,
        callerRoot: ctx.callerRoot,
        isCallerLinkedWorktree: ctx.isCallerLinkedWorktree,
        fetchError,
        error: err && err.message ? err.message : String(err),
      };
    }

    const callerWorktree = ctx.isCallerLinkedWorktree
      ? inspectWorktreeAgainstOriginMain(ctx.callerRoot, execGit)
      : null;

    const busyMarker = findBusyGitMarker(ctx.gitCommonDir);
    if (busyMarker) {
      const counts = parseAheadBehind(execGit(ctx.mainRoot, ['rev-list', '--left-right', '--count', 'HEAD...origin/main']));
      return {
        status: 'busy',
        reason: `git operation in progress (${busyMarker})`,
        mainRoot: ctx.mainRoot,
        callerRoot: ctx.callerRoot,
        isCallerLinkedWorktree: ctx.isCallerLinkedWorktree,
        ahead: counts.ahead,
        behind: counts.behind,
        originSha,
        fetchError,
        callerWorktree,
      };
    }

    const branch = getBranchShort(ctx.mainRoot, execGit);
    const { ahead, behind } = parseAheadBehind(
      execGit(ctx.mainRoot, ['rev-list', '--left-right', '--count', 'HEAD...origin/main'])
    );
    const beforeSha = execGit(ctx.mainRoot, ['rev-parse', 'HEAD']).trim();
    const beforeVersion = readPackageVersion(ctx.mainRoot);

    if (branch !== 'main') {
      return {
        status: 'wrong_branch',
        reason: branch ? `checked out on '${branch}' instead of 'main'` : 'HEAD is detached',
        branch,
        mainRoot: ctx.mainRoot,
        callerRoot: ctx.callerRoot,
        isCallerLinkedWorktree: ctx.isCallerLinkedWorktree,
        beforeSha,
        originSha,
        ahead,
        behind,
        fetchError,
        callerWorktree,
      };
    }

    if (behind === 0) {
      return {
        status: 'up_to_date',
        mainRoot: ctx.mainRoot,
        callerRoot: ctx.callerRoot,
        isCallerLinkedWorktree: ctx.isCallerLinkedWorktree,
        beforeSha,
        afterSha: beforeSha,
        beforeVersion,
        afterVersion: beforeVersion,
        originSha,
        ahead,
        behind: 0,
        commitsSynced: 0,
        fetchError,
        callerWorktree,
      };
    }

    const dirtyPorcelain = execGit(ctx.mainRoot, ['status', '--porcelain', '--untracked-files=no']).trim();
    if (dirtyPorcelain.length > 0) {
      return {
        status: 'dirty',
        reason: 'shared main checkout has uncommitted tracked changes',
        mainRoot: ctx.mainRoot,
        callerRoot: ctx.callerRoot,
        isCallerLinkedWorktree: ctx.isCallerLinkedWorktree,
        beforeSha,
        originSha,
        ahead,
        behind,
        fetchError,
        callerWorktree,
      };
    }

    if (ahead > 0) {
      return {
        status: 'diverged',
        reason: `shared main checkout has ${ahead} local commit(s) not on origin/main`,
        mainRoot: ctx.mainRoot,
        callerRoot: ctx.callerRoot,
        isCallerLinkedWorktree: ctx.isCallerLinkedWorktree,
        beforeSha,
        originSha,
        ahead,
        behind,
        fetchError,
        callerWorktree,
      };
    }

    const beforeAgentsHash = hashFileIfExists(path.join(ctx.mainRoot, 'AGENTS.md'));
    const beforeLockHash = hashFileIfExists(path.join(ctx.mainRoot, 'package-lock.json'));

    try {
      execGit(ctx.mainRoot, ['merge', '--ff-only', '--quiet', 'origin/main'], 15_000);
    } catch (err) {
      return {
        status: 'ff_failed',
        reason: err && err.message ? err.message.split('\n')[0] : String(err),
        mainRoot: ctx.mainRoot,
        callerRoot: ctx.callerRoot,
        isCallerLinkedWorktree: ctx.isCallerLinkedWorktree,
        beforeSha,
        originSha,
        ahead,
        behind,
        fetchError,
        callerWorktree,
      };
    }

    const afterSha = execGit(ctx.mainRoot, ['rev-parse', 'HEAD']).trim();
    const afterVersion = readPackageVersion(ctx.mainRoot);
    const afterAgentsHash = hashFileIfExists(path.join(ctx.mainRoot, 'AGENTS.md'));
    const afterLockHash = hashFileIfExists(path.join(ctx.mainRoot, 'package-lock.json'));

    return {
      status: 'fast_forwarded',
      mainRoot: ctx.mainRoot,
      callerRoot: ctx.callerRoot,
      isCallerLinkedWorktree: ctx.isCallerLinkedWorktree,
      beforeSha,
      afterSha,
      beforeVersion,
      afterVersion,
      originSha,
      ahead: 0,
      behind: 0,
      commitsSynced: behind,
      agentsChanged: beforeAgentsHash !== afterAgentsHash,
      lockfileChanged: beforeLockHash !== afterLockHash,
      fetchError,
      callerWorktree,
    };
  } finally {
    lock.release();
  }
}

function formatVersionSuffix(ver) {
  return ver ? ` (v${ver})` : '';
}

function handleSessionStart(input = {}, overrides = {}) {
  const inputCwd =
    (input && typeof input.cwd === 'string' && input.cwd.trim()) ||
    (input && Array.isArray(input.workspacePaths) && input.workspacePaths[0]) ||
    DEFAULT_REPO_ROOT;

  const result = syncMainCheckout(
    {
      cwd: inputCwd,
      fetch: overrides.fetch !== false,
      fetchTimeoutMs: overrides.fetchTimeoutMs,
    },
    overrides
  );

  const notices = [];

  if (result.status === 'fast_forwarded') {
    const beforeShort = (result.beforeSha || '').slice(0, 7);
    const afterShort = (result.afterSha || '').slice(0, 7);
    let msg =
      `[Main Checkout Sync] Fast-forwarded shared main checkout (${result.mainRoot}) by ` +
      `${result.commitsSynced} commit(s) (${beforeShort}${formatVersionSuffix(result.beforeVersion)} -> ` +
      `${afterShort}${formatVersionSuffix(result.afterVersion)}) to match origin/main.`;
    if (result.agentsChanged) {
      msg += ' AGENTS.md changed during sync — re-read AGENTS.md before proceeding.';
    }
    if (result.lockfileChanged) {
      msg += ' package-lock.json changed — run npm ci if dependencies are out of sync.';
    }
    notices.push(msg);
  } else if (
    result.behind > 0 &&
    (result.status === 'dirty' ||
      result.status === 'diverged' ||
      result.status === 'wrong_branch' ||
      result.status === 'busy' ||
      result.status === 'ff_failed')
  ) {
    const originShort = (result.originSha || '').slice(0, 7);
    notices.push(
      `[Main Checkout Sync] WARNING: Shared main checkout (${result.mainRoot}) is ${result.behind} commit(s) ` +
        `behind origin/main (${originShort}) and could NOT be fast-forwarded (${result.reason}). ` +
        `Do NOT audit or treat local main files as current — inspect origin/main or work in a fresh worktree from origin/main.`
    );
  }

  if (result.callerWorktree && result.callerWorktree.behind > 0) {
    const originShort = (result.originSha || '').slice(0, 7);
    const branchLabel = result.callerWorktree.branch || 'detached HEAD';
    notices.push(
      `[Main Checkout Sync] Active linked worktree (${result.callerWorktree.path}, ${branchLabel}) is ` +
        `${result.callerWorktree.behind} commit(s) behind origin/main (${originShort}). ` +
        `Run \`git fetch origin main && git rebase origin/main\` (if clean) before auditing or editing.`
    );
  }

  if (notices.length === 0) {
    return {};
  }

  return {
    injectSteps: [
      {
        systemMessage: {
          systemMessage: notices.join('\n'),
        },
      },
    ],
  };
}

function readStdinJson() {
  try {
    const raw = fs.readFileSync(0, 'utf8').trim();
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

function runCli(argv = process.argv.slice(2)) {
  const isHook = argv.includes('--hook');
  const noFetch = argv.includes('--no-fetch');
  const quiet = argv.includes('--quiet');
  const asJson = argv.includes('--json');

  if (isHook) {
    const input = readStdinJson();
    const out = handleSessionStart(input, { fetch: !noFetch });
    process.stdout.write(JSON.stringify(out) + '\n');
    return 0;
  }

  const res = syncMainCheckout({ cwd: process.cwd(), fetch: !noFetch });
  if (asJson) {
    process.stdout.write(JSON.stringify(res, null, 2) + '\n');
    return res.status === 'fast_forwarded' || res.status === 'up_to_date' || res.status === 'locked' ? 0 : 1;
  }

  if (!quiet) {
    if (res.status === 'fast_forwarded') {
      console.log(
        `✓ Fast-forwarded ${res.mainRoot} by ${res.commitsSynced} commit(s): ` +
          `${res.beforeSha.slice(0, 7)}${formatVersionSuffix(res.beforeVersion)} -> ` +
          `${res.afterSha.slice(0, 7)}${formatVersionSuffix(res.afterVersion)}`
      );
      if (res.agentsChanged) console.log('  Note: AGENTS.md updated during sync.');
      if (res.lockfileChanged) console.log('  Note: package-lock.json updated; run `npm ci` if needed.');
    } else if (res.status === 'up_to_date') {
      console.log(
        `✓ Shared main checkout (${res.mainRoot}) is up to date with origin/main ` +
          `(${res.afterSha.slice(0, 7)}${formatVersionSuffix(res.afterVersion)})`
      );
    } else if (res.status === 'locked') {
      console.log(`⏳ Another sync is already running for ${res.mainRoot}; skipped.`);
    } else {
      console.warn(
        `⚠ Could not sync ${res.mainRoot || 'main checkout'} (${res.status}): ${res.reason || res.error || 'unknown error'}`
      );
    }
    if (res.callerWorktree && res.callerWorktree.behind > 0) {
      console.warn(
        `⚠ Current linked worktree (${res.callerWorktree.path}) is ${res.callerWorktree.behind} commit(s) behind origin/main.`
      );
    }
  }

  return res.status === 'fast_forwarded' || res.status === 'up_to_date' || res.status === 'locked' ? 0 : 1;
}

if (require.main === module) {
  try {
    const code = runCli();
    if (code) process.exit(code);
  } catch {
    if (process.argv.includes('--hook')) {
      process.stdout.write('{}\n');
    } else {
      process.exit(1);
    }
  }
} else {
  module.exports = {
    syncMainCheckout,
    handleSessionStart,
    parseWorktreeListPorcelain,
    parseAheadBehind,
    resolveCheckoutContext,
    acquireSyncLock,
    LOCK_DIR_NAME,
    STALE_LOCK_MS,
  };
}
