import fs from 'fs';
import os from 'os';
import path from 'path';
import { execFileSync, spawnSync } from 'child_process';

const { handlePostToolUse, handleStop, summarizeRunJobs, extractCommandPathCandidates } = require('../scripts/agy-ci-hook.js');
const {
  syncMainCheckout,
  handleSessionStart,
  LOCK_DIR_NAME,
  STALE_LOCK_MS,
} = require('../scripts/sync-main-checkout.js');
const REPO_ROOT = path.resolve(__dirname, '..');
const SHA_A = '1111111111111111111111111111111111111111';
const SHA_B = '2222222222222222222222222222222222222222';

const mkFetch = (runNumber: number, status: string, conclusion: string | null, jobs: unknown[], runId: number) =>
  jest.fn(async (url: string) =>
    url.includes('/jobs')
      ? { jobs }
      : { workflow_runs: [{ run_number: runNumber, head_sha: SHA_B, status, conclusion, html_url: `https://github.com/NathanBWaters/trioevo/actions/runs/${runId}`, jobs_url: `https://api.github.com/repos/NathanBWaters/trioevo/actions/runs/${runId}/jobs` }] }
  );

describe('CI & Antigravity verification hooks', () => {
  const tempDirs: string[] = [];
  const nextArtifactDir = () => { const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'trioevo-ci-hooks-test-')); tempDirs.push(dir); return dir; };
  afterEach(() => { while (tempDirs.length > 0) fs.rmSync(tempDirs.pop()!, { recursive: true, force: true }); });

  it('configures .agents/hooks.json with valid PostToolUse and Stop schemas', () => {
    const hooksPath = path.join(REPO_ROOT, '.agents', 'hooks.json');
    expect(fs.existsSync(hooksPath)).toBe(true);
    const gate = JSON.parse(fs.readFileSync(hooksPath, 'utf8'))['github-ci-gate'];
    expect(gate).toBeDefined();
    expect([Array.isArray(gate.PostToolUse), gate.PostToolUse[0].matcher, Array.isArray(gate.PostToolUse[0].hooks), gate.PostToolUse[0].hooks[0].command]).toEqual([true, 'edit_file|write_file|run_command', true, 'node ../scripts/agy-ci-hook.js post-tool']);
    expect([Array.isArray(gate.Stop), gate.Stop[0].command, gate.Stop[0].matcher]).toEqual([true, 'node ../scripts/agy-ci-hook.js stop', undefined]);
    expect(fs.existsSync(path.resolve(REPO_ROOT, '.agents', '../scripts/agy-ci-hook.js'))).toBe(true);
  });

  it('ships an executable .githooks/pre-push enforcing version bumps and verification gates', () => {
    const prePushPath = path.join(REPO_ROOT, '.githooks', 'pre-push');
    expect(fs.existsSync(prePushPath)).toBe(true);
    expect(fs.statSync(prePushPath).mode & 0o111).not.toBe(0);
    const content = fs.readFileSync(prePushPath, 'utf8');
    for (const needle of ['refs/heads/main', 'package.json', 'npm run typecheck', 'npm run lint', 'npm run validate:icons', 'npm run test:fast']) expect(content).toContain(needle);
  });

  it('allows read-only turns immediately with zero git or network calls', async () => {
    const artifactDir = nextArtifactDir(), fetchJson = jest.fn(), getGitStatusPorcelain = jest.fn();
    expect(await handleStop({ terminationReason: 'NO_TOOL_CALL', fullyIdle: true, artifactDirectoryPath: artifactDir }, { repoRoot: REPO_ROOT, fetchJson, getGitStatusPorcelain })).toEqual({ decision: 'allow' });
    expect(getGitStatusPorcelain).not.toHaveBeenCalled();
    expect(fetchJson).not.toHaveBeenCalled();
  });

  it('allows yielding turns when fullyIdle is false or when terminationReason is non-completion', async () => {
    const artifactDir = nextArtifactDir(), getGitStatusPorcelain = jest.fn(() => ' M src/index.ts\n');
    handlePostToolUse({ toolCall: { name: 'edit_file', args: { Path: path.join(REPO_ROOT, 'package.json') } }, artifactDirectoryPath: artifactDir }, { repoRoot: REPO_ROOT, getHeadSha: () => SHA_A });
    expect(await handleStop({ terminationReason: 'NO_TOOL_CALL', fullyIdle: false, artifactDirectoryPath: artifactDir }, { repoRoot: REPO_ROOT, getGitStatusPorcelain })).toEqual({ decision: 'allow' });
    expect(await handleStop({ terminationReason: 'TERMINAL_STEP_TYPE', fullyIdle: true, artifactDirectoryPath: artifactDir }, { repoRoot: REPO_ROOT, getGitStatusPorcelain })).toEqual({ decision: 'allow' });
    expect(getGitStatusPorcelain).not.toHaveBeenCalled();
  });

  it('blocks dirty working trees up to 3 bounces before failing open', async () => {
    const artifactDir = nextArtifactDir();
    handlePostToolUse({ toolCall: { name: 'edit_file', args: { Path: path.join(REPO_ROOT, 'AGENTS.md') } }, artifactDirectoryPath: artifactDir }, { repoRoot: REPO_ROOT, getHeadSha: () => SHA_A });
    const deps = { repoRoot: REPO_ROOT, getGitStatusPorcelain: () => ' M AGENTS.md\n' };
    for (let i = 0; i < 3; i += 1) {
      const res = await handleStop({ terminationReason: 'NO_TOOL_CALL', fullyIdle: true, artifactDirectoryPath: artifactDir }, deps);
      expect(res.decision).toBe('continue');
      expect(res.reason).toContain('uncommitted changes');
    }
    expect(await handleStop({ terminationReason: 'NO_TOOL_CALL', fullyIdle: true, artifactDirectoryPath: artifactDir }, deps)).toEqual({ decision: 'allow' });
  });

  it('blocks unpushed commits ahead of origin/main', async () => {
    const artifactDir = nextArtifactDir();
    handlePostToolUse({ toolCall: { name: 'run_command', args: { CommandLine: 'git commit -m "test"' } }, artifactDirectoryPath: artifactDir }, { repoRoot: REPO_ROOT, getHeadSha: () => SHA_A });
    const res = await handleStop({ terminationReason: 'NO_TOOL_CALL', fullyIdle: true, artifactDirectoryPath: artifactDir }, { repoRoot: REPO_ROOT, getGitStatusPorcelain: () => '', getAheadCount: () => 1 });
    expect(res.decision).toBe('continue');
    expect(res.reason).toContain('unpushed commits');
  });

  it('continues with schedule instructions when GitHub Actions is in_progress', async () => {
    const artifactDir = nextArtifactDir();
    handlePostToolUse({ toolCall: { name: 'run_command', args: { CommandLine: 'git push origin main' } }, artifactDirectoryPath: artifactDir }, { repoRoot: REPO_ROOT, getHeadSha: () => SHA_B, now: () => 1_000_000 });
    const fetchJson = mkFetch(169, 'in_progress', null, [{ name: 'build', status: 'in_progress', conclusion: null, steps: [{ number: 5, name: 'Run guardrails', status: 'completed', conclusion: 'success' }, { number: 6, name: 'Run Jest fast', status: 'in_progress', conclusion: null }] }], 999);
    const res = await handleStop({ terminationReason: 'NO_TOOL_CALL', fullyIdle: true, artifactDirectoryPath: artifactDir }, { repoRoot: REPO_ROOT, getGitStatusPorcelain: () => '', getAheadCount: () => 0, getHeadSha: () => SHA_B, fetchJson });
    expect(res.decision).toBe('continue');
    for (const s of ['run #169', 'build -> Run Jest fast', 'schedule']) expect(res.reason).toContain(s);
  });

  it('forces self-heal when GitHub Actions fails and reports the failed step', async () => {
    const artifactDir = nextArtifactDir();
    handlePostToolUse({ toolCall: { name: 'run_command', args: { CommandLine: 'git push origin main' } }, artifactDirectoryPath: artifactDir }, { repoRoot: REPO_ROOT, getHeadSha: () => SHA_B, now: () => 1_000_000 });
    const fetchJson = mkFetch(170, 'completed', 'failure', [{ name: 'build', status: 'completed', conclusion: 'failure', steps: [{ number: 7, name: 'Install Playwright Chromium', status: 'completed', conclusion: 'failure' }] }], 1000);
    const res = await handleStop({ terminationReason: 'NO_TOOL_CALL', fullyIdle: true, artifactDirectoryPath: artifactDir }, { repoRoot: REPO_ROOT, getGitStatusPorcelain: () => '', getAheadCount: () => 0, getHeadSha: () => SHA_B, fetchJson });
    expect(res.decision).toBe('continue');
    for (const s of ['FAILED', 'build -> Install Playwright Chromium', 'https://github.com/NathanBWaters/trioevo/actions/runs/1000']) expect(res.reason).toContain(s);
  });

  it('allows completion and caches verifiedSha once GitHub Actions passes', async () => {
    const artifactDir = nextArtifactDir();
    handlePostToolUse({ toolCall: { name: 'run_command', args: { CommandLine: 'git push origin main' } }, artifactDirectoryPath: artifactDir }, { repoRoot: REPO_ROOT, getHeadSha: () => SHA_B, now: () => 1_000_000 });
    const fetchJson = mkFetch(171, 'completed', 'success', [{ name: 'build', status: 'completed', conclusion: 'success', steps: [] }], 1001);
    const deps = { repoRoot: REPO_ROOT, getGitStatusPorcelain: () => '', getAheadCount: () => 0, getHeadSha: () => SHA_B, fetchJson };
    expect(await handleStop({ terminationReason: 'NO_TOOL_CALL', fullyIdle: true, artifactDirectoryPath: artifactDir }, deps)).toEqual({ decision: 'allow' });
    expect(fetchJson).toHaveBeenCalledTimes(2);
    expect(await handleStop({ terminationReason: 'NO_TOOL_CALL', fullyIdle: true, artifactDirectoryPath: artifactDir }, deps)).toEqual({ decision: 'allow' });
    expect(fetchJson).toHaveBeenCalledTimes(2);
  });

  it('summarizes job steps cleanly via summarizeRunJobs', () => {
    expect(summarizeRunJobs({ jobs: [{ name: 'build', status: 'completed', conclusion: 'success', steps: [] }, { name: 'deploy', status: 'in_progress', conclusion: null, steps: [{ name: 'Deploy to GitHub Pages', status: 'in_progress' }] }] })).toEqual({ activeStep: 'deploy -> Deploy to GitHub Pages', failedStep: null });
  });

  it('runs cleanly as a subprocess invoked from .agents/ matching hooks.json cwd', () => {
    const artifactDir = nextArtifactDir(), agentsCwd = path.join(REPO_ROOT, '.agents');
    const postTool = spawnSync('node', ['../scripts/agy-ci-hook.js', 'post-tool'], { cwd: agentsCwd, input: JSON.stringify({ toolCall: { name: 'edit_file', args: { Path: path.join(REPO_ROOT, 'package.json') } }, artifactDirectoryPath: artifactDir }), encoding: 'utf8' });
    expect([postTool.status, JSON.parse(postTool.stdout.trim()), fs.existsSync(path.join(artifactDir, 'ci-gate-state.json'))]).toEqual([0, {}, true]);

    const stopYield = spawnSync('node', ['../scripts/agy-ci-hook.js', 'stop'], { cwd: agentsCwd, input: JSON.stringify({ terminationReason: 'NO_TOOL_CALL', fullyIdle: false, artifactDirectoryPath: artifactDir }), encoding: 'utf8' });
    expect([stopYield.status, JSON.parse(stopYield.stdout.trim())]).toEqual([0, { decision: 'allow' }]);
  });

  it('scopes dirty/ahead/CI checks to a linked worktree and ignores dirty main checkout', async () => {
    const artifactDir = nextArtifactDir(), linkedWorktree = path.resolve(REPO_ROOT, '..', 'trioevo-wt-parallel-task');
    const findLinkedWorktreeForPath = (p: string) => (p.startsWith(linkedWorktree) ? linkedWorktree : null);
    handlePostToolUse({ toolCall: { name: 'edit_file', args: { Path: path.join(linkedWorktree, 'AGENTS.md') } }, artifactDirectoryPath: artifactDir }, { repoRoot: REPO_ROOT, dirExists: (d: string) => d === linkedWorktree, findLinkedWorktreeForPath, getHeadSha: () => SHA_A });

    const dirtyRes = await handleStop({ terminationReason: 'NO_TOOL_CALL', fullyIdle: true, artifactDirectoryPath: artifactDir }, { repoRoot: REPO_ROOT, dirExists: (d: string) => d === linkedWorktree, getGitStatusPorcelain: (d: string) => (d === linkedWorktree ? ' M AGENTS.md\n' : ' M unrelated.ts\n'), getAheadCount: () => 0, getHeadSha: () => SHA_A });
    expect(dirtyRes.decision).toBe('continue');
    expect(dirtyRes.reason).toContain(linkedWorktree);
    expect(dirtyRes.reason).toContain('git push origin HEAD:main');

    handlePostToolUse({ toolCall: { name: 'run_command', args: { CommandLine: `cd "${linkedWorktree}" && git push origin HEAD:main` } }, artifactDirectoryPath: artifactDir }, { repoRoot: REPO_ROOT, dirExists: (d: string) => d === linkedWorktree, findLinkedWorktreeForPath, getHeadSha: (d: string) => (d === linkedWorktree ? SHA_B : SHA_A), now: () => 2_000_000 });
    const fetchJson = mkFetch(210, 'completed', 'success', [{ name: 'build', status: 'completed', conclusion: 'success', steps: [] }], 2010);
    const getGitStatusPorcelain = jest.fn(() => ' M other-agent-file.ts\n');
    expect(await handleStop({ terminationReason: 'NO_TOOL_CALL', fullyIdle: true, artifactDirectoryPath: artifactDir }, { repoRoot: REPO_ROOT, dirExists: () => false, getGitStatusPorcelain, getHeadSha: () => SHA_A, fetchJson })).toEqual({ decision: 'allow' });
    expect(getGitStatusPorcelain).not.toHaveBeenCalled();
    expect(fetchJson).toHaveBeenCalledTimes(2);
  });

  it('extracts linked worktree path candidates from git -C, cd, and WT assignments', () => {
    expect(extractCommandPathCandidates('WT="../trioevo-wt-fix" && cd "$WT" && git -C ../trioevo-wt-fix push origin HEAD:main')).toEqual(['../trioevo-wt-fix', '../trioevo-wt-fix']);
    expect(extractCommandPathCandidates("cd '/Users/nathan/repo/trioevo-wt-demo' && git commit -m 'hi'")).toEqual(['/Users/nathan/repo/trioevo-wt-demo']);
  });

  it('allows cleanly when an unpushed linked worktree is discarded before Stop', async () => {
    const artifactDir = nextArtifactDir(), linkedWorktree = path.resolve(REPO_ROOT, '..', 'trioevo-wt-discarded');
    handlePostToolUse({ toolCall: { name: 'edit_file', args: { Path: path.join(linkedWorktree, 'AGENTS.md') } }, artifactDirectoryPath: artifactDir }, { repoRoot: REPO_ROOT, dirExists: (d: string) => d === linkedWorktree, findLinkedWorktreeForPath: () => linkedWorktree, getHeadSha: () => SHA_A });
    const getGitStatusPorcelain = jest.fn(() => ' M other-agent-dirty.ts\n');
    expect(await handleStop({ terminationReason: 'NO_TOOL_CALL', fullyIdle: true, artifactDirectoryPath: artifactDir }, { repoRoot: REPO_ROOT, dirExists: () => false, getGitStatusPorcelain })).toEqual({ decision: 'allow' });
    expect(getGitStatusPorcelain).not.toHaveBeenCalled();
  });

  it('configures .agents/hooks.json with valid SessionStart main-checkout-sync hook', () => {
    const hooksPath = path.join(REPO_ROOT, '.agents', 'hooks.json');
    const parsed = JSON.parse(fs.readFileSync(hooksPath, 'utf8'));
    const syncHook = parsed['main-checkout-sync'];
    expect(syncHook).toBeDefined();
    expect(Array.isArray(syncHook.SessionStart)).toBe(true);
    expect(syncHook.SessionStart[0].command).toBe('node ../scripts/sync-main-checkout.js --hook');
    expect(syncHook.SessionStart[0].matcher).toBeUndefined();
    expect(fs.existsSync(path.resolve(REPO_ROOT, '.agents', '../scripts/sync-main-checkout.js'))).toBe(true);
  });

  it('auto-syncs shared main checkout after successful git push and skips on errors or non-push commands', () => {
    const artifactDir = nextArtifactDir();
    const syncSpy = jest.fn(() => ({ status: 'fast_forwarded' }));

    handlePostToolUse(
      { toolCall: { name: 'run_command', args: { CommandLine: 'git commit -m "wip"' } }, artifactDirectoryPath: artifactDir },
      { repoRoot: REPO_ROOT, getHeadSha: () => SHA_A, syncMainCheckout: syncSpy }
    );
    expect(syncSpy).not.toHaveBeenCalled();

    handlePostToolUse(
      { toolCall: { name: 'run_command', args: { CommandLine: 'git push origin HEAD:main' } }, error: 'exit status 1', artifactDirectoryPath: artifactDir },
      { repoRoot: REPO_ROOT, getHeadSha: () => SHA_B, syncMainCheckout: syncSpy }
    );
    expect(syncSpy).not.toHaveBeenCalled();

    handlePostToolUse(
      { toolCall: { name: 'run_command', args: { CommandLine: 'git push origin HEAD:main' } }, artifactDirectoryPath: artifactDir },
      { repoRoot: REPO_ROOT, getHeadSha: () => SHA_B, getOriginMainSha: () => SHA_B, syncMainCheckout: syncSpy }
    );
    expect(syncSpy).toHaveBeenCalledTimes(1);
    expect(syncSpy).toHaveBeenLastCalledWith({ cwd: REPO_ROOT, fetch: false, fetchTimeoutMs: 4_000 });

    handlePostToolUse(
      { toolCall: { name: 'run_command', args: { CommandLine: 'git push origin HEAD:main' } }, artifactDirectoryPath: artifactDir },
      { repoRoot: REPO_ROOT, getHeadSha: () => SHA_B, getOriginMainSha: () => SHA_A, syncMainCheckout: syncSpy }
    );
    expect(syncSpy).toHaveBeenCalledTimes(2);
    expect(syncSpy).toHaveBeenLastCalledWith({ cwd: REPO_ROOT, fetch: true, fetchTimeoutMs: 4_000 });
  });
});

describe('Shared main checkout auto-sync (scripts/sync-main-checkout.js)', () => {
  const tempRoots: string[] = [];

  const cleanGitEnv = () => {
    const env: NodeJS.ProcessEnv = { ...process.env };
    for (const key of [
      'GIT_DIR',
      'GIT_WORK_TREE',
      'GIT_INDEX_FILE',
      'GIT_COMMON_DIR',
      'GIT_OBJECT_DIRECTORY',
      'GIT_ALTERNATE_OBJECT_DIRECTORIES',
      'GIT_PREFIX',
      'GIT_SUPER_PREFIX',
    ]) {
      delete env[key];
    }
    return {
      ...env,
      GIT_AUTHOR_NAME: 'Test Bot',
      GIT_AUTHOR_EMAIL: 'test@example.com',
      GIT_COMMITTER_NAME: 'Test Bot',
      GIT_COMMITTER_EMAIL: 'test@example.com',
    };
  };

  const git = (cwd: string, args: string[]) =>
    execFileSync('git', args, {
      cwd,
      encoding: 'utf8',
      env: cleanGitEnv(),
      stdio: ['ignore', 'pipe', 'pipe'],
    }).trim();

  const createFixture = () => {
    const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'trioevo-main-sync-test-')));
    tempRoots.push(root);
    const bareDir = path.join(root, 'origin.git');
    const mainDir = path.join(root, 'main');
    const wtDir = path.join(root, 'wt-feature');

    fs.mkdirSync(bareDir, { recursive: true });
    git(bareDir, ['init', '--bare', '--initial-branch=main']);

    git(root, ['clone', bareDir, mainDir]);
    fs.writeFileSync(path.join(mainDir, 'package.json'), JSON.stringify({ name: 'fixture', version: '0.1.1' }, null, 2) + '\n');
    fs.writeFileSync(path.join(mainDir, 'AGENTS.md'), '# Rules v1\n');
    git(mainDir, ['add', 'package.json', 'AGENTS.md']);
    git(mainDir, ['commit', '-m', 'init (v0.1.1)']);
    git(mainDir, ['push', '-u', 'origin', 'main']);

    git(mainDir, ['worktree', 'add', '-b', 'wt/feature', wtDir, 'origin/main']);
    return { root, bareDir, mainDir, wtDir };
  };

  afterEach(() => {
    while (tempRoots.length > 0) {
      fs.rmSync(tempRoots.pop()!, { recursive: true, force: true });
    }
  });

  it('fast-forwards a clean shared main checkout after a linked worktree pushes to origin/main', () => {
    const { mainDir, wtDir } = createFixture();

    fs.writeFileSync(path.join(wtDir, 'package.json'), JSON.stringify({ name: 'fixture', version: '0.1.2' }, null, 2) + '\n');
    fs.writeFileSync(path.join(wtDir, 'AGENTS.md'), '# Rules v2\n');
    git(wtDir, ['add', 'package.json', 'AGENTS.md']);
    git(wtDir, ['commit', '-m', 'update rules (v0.1.2)']);
    git(wtDir, ['push', 'origin', 'HEAD:main']);

    const hookOut = handleSessionStart({ cwd: mainDir });
    expect(Array.isArray(hookOut.injectSteps)).toBe(true);
    const message = hookOut.injectSteps[0].systemMessage.systemMessage;
    expect(message).toContain('Fast-forwarded shared main checkout');
    expect(message).toContain('(v0.1.1) ->');
    expect(message).toContain('(v0.1.2)');
    expect(message).toContain('AGENTS.md changed');
    expect(JSON.parse(fs.readFileSync(path.join(mainDir, 'package.json'), 'utf8')).version).toBe('0.1.2');

    // Second run when already synced is a quiet no-op
    expect(handleSessionStart({ cwd: mainDir })).toEqual({});
  });

  it('never touches a dirty shared main checkout and injects a staleness warning', () => {
    const { mainDir, wtDir } = createFixture();

    fs.writeFileSync(path.join(wtDir, 'package.json'), JSON.stringify({ name: 'fixture', version: '0.1.2' }, null, 2) + '\n');
    git(wtDir, ['add', 'package.json']);
    git(wtDir, ['commit', '-m', 'bump (v0.1.2)']);
    git(wtDir, ['push', 'origin', 'HEAD:main']);

    const dirtyContent = '# Uncommitted local edit\n';
    fs.writeFileSync(path.join(mainDir, 'AGENTS.md'), dirtyContent);

    const res = syncMainCheckout({ cwd: mainDir });
    expect(res.status).toBe('dirty');
    expect(res.behind).toBe(1);
    expect(fs.readFileSync(path.join(mainDir, 'AGENTS.md'), 'utf8')).toBe(dirtyContent);

    const hookOut = handleSessionStart({ cwd: mainDir });
    expect(hookOut.injectSteps[0].systemMessage.systemMessage).toContain('WARNING: Shared main checkout');
    expect(hookOut.injectSteps[0].systemMessage.systemMessage).toContain('1 commit(s) behind origin/main');
  });

  it('refuses to overwrite diverged main or non-main branch checkouts', () => {
    const { mainDir, wtDir } = createFixture();

    fs.writeFileSync(path.join(wtDir, 'package.json'), JSON.stringify({ name: 'fixture', version: '0.1.2' }, null, 2) + '\n');
    git(wtDir, ['add', 'package.json']);
    git(wtDir, ['commit', '-m', 'remote bump']);
    git(wtDir, ['push', 'origin', 'HEAD:main']);

    // Local unpushed commit on main -> diverged
    fs.writeFileSync(path.join(mainDir, 'AGENTS.md'), '# local commit\n');
    git(mainDir, ['add', 'AGENTS.md']);
    git(mainDir, ['commit', '-m', 'local diverge']);

    const diverged = syncMainCheckout({ cwd: mainDir });
    expect(diverged.status).toBe('diverged');
    expect(diverged.ahead).toBe(1);
    expect(diverged.behind).toBe(1);

    // Non-main branch -> wrong_branch
    git(mainDir, ['checkout', '-b', 'side-branch']);
    const wrongBranch = syncMainCheckout({ cwd: mainDir });
    expect(wrongBranch.status).toBe('wrong_branch');
  });

  it('respects an active sync lock and reclaims stale locks automatically', () => {
    const { mainDir, wtDir } = createFixture();
    const lockDir = path.join(mainDir, '.git', LOCK_DIR_NAME);

    fs.writeFileSync(path.join(wtDir, 'package.json'), JSON.stringify({ name: 'fixture', version: '0.1.2' }, null, 2) + '\n');
    git(wtDir, ['add', 'package.json']);
    git(wtDir, ['commit', '-m', 'remote bump']);
    git(wtDir, ['push', 'origin', 'HEAD:main']);

    fs.mkdirSync(lockDir);
    fs.writeFileSync(path.join(lockDir, 'owner.json'), JSON.stringify({ pid: 99999, startedAtMs: 1_000_000 }));
    expect(syncMainCheckout({ cwd: mainDir }, { now: () => 1_005_000 }).status).toBe('locked');

    const reclaimed = syncMainCheckout({ cwd: mainDir }, { now: () => 1_000_000 + STALE_LOCK_MS + 1_000 });
    expect(reclaimed.status).toBe('fast_forwarded');
    expect(fs.existsSync(lockDir)).toBe(false);
  });

  it('syncs main AND warns when SessionStart runs inside a behind linked worktree', () => {
    const { mainDir, wtDir } = createFixture();

    // Push a commit directly via a second temporary worktree so wtDir falls behind origin/main
    const wt2Dir = path.join(path.dirname(mainDir), 'wt-other');
    git(mainDir, ['worktree', 'add', '-b', 'wt/other', wt2Dir, 'origin/main']);
    fs.writeFileSync(path.join(wt2Dir, 'package.json'), JSON.stringify({ name: 'fixture', version: '0.1.2' }, null, 2) + '\n');
    git(wt2Dir, ['add', 'package.json']);
    git(wt2Dir, ['commit', '-m', 'other agent push']);
    git(wt2Dir, ['push', 'origin', 'HEAD:main']);

    const hookOut = handleSessionStart({ cwd: wtDir });
    const message = hookOut.injectSteps[0].systemMessage.systemMessage;
    expect(message).toContain('Fast-forwarded shared main checkout');
    expect(message).toContain('Active linked worktree');
    expect(message).toContain('1 commit(s) behind origin/main');
    expect(JSON.parse(fs.readFileSync(path.join(mainDir, 'package.json'), 'utf8')).version).toBe('0.1.2');
  });

  it('ignores orphaned REBASE_HEAD files while respecting active rebase-merge directories', () => {
    const { mainDir, wtDir } = createFixture();

    fs.writeFileSync(path.join(wtDir, 'package.json'), JSON.stringify({ name: 'fixture', version: '0.1.2' }, null, 2) + '\n');
    git(wtDir, ['add', 'package.json']);
    git(wtDir, ['commit', '-m', 'remote bump']);
    git(wtDir, ['push', 'origin', 'HEAD:main']);

    // Active rebase-merge directory must block sync
    const rebaseMergeDir = path.join(mainDir, '.git', 'rebase-merge');
    fs.mkdirSync(rebaseMergeDir);
    expect(syncMainCheckout({ cwd: mainDir }).status).toBe('busy');
    fs.rmSync(rebaseMergeDir, { recursive: true, force: true });

    // Orphaned REBASE_HEAD alone (no rebase-merge/rebase-apply) must NOT block sync
    fs.writeFileSync(path.join(mainDir, '.git', 'REBASE_HEAD'), 'deadbeef\n');
    const synced = syncMainCheckout({ cwd: mainDir });
    expect(synced.status).toBe('fast_forwarded');
    expect(JSON.parse(fs.readFileSync(path.join(mainDir, 'package.json'), 'utf8')).version).toBe('0.1.2');
  });

  it('runs cleanly as a --hook subprocess invoked from .agents/ matching hooks.json cwd', () => {
    const { mainDir } = createFixture();
    const agentsCwd = path.join(REPO_ROOT, '.agents');
    const proc = spawnSync('node', ['../scripts/sync-main-checkout.js', '--hook', '--no-fetch'], {
      cwd: agentsCwd,
      env: cleanGitEnv(),
      input: JSON.stringify({ cwd: mainDir }),
      encoding: 'utf8',
    });
    expect(proc.status).toBe(0);
    expect(JSON.parse(proc.stdout.trim())).toEqual({});
  });
});
