import fs from 'fs';
import os from 'os';
import path from 'path';
import { spawnSync } from 'child_process';

const { handlePostToolUse, handleStop, summarizeRunJobs, extractCommandPathCandidates } = require('../scripts/agy-ci-hook.js');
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
});
