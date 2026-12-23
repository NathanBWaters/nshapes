/**
 * TrioEvo Item, Visual FX & Sound FX Feedback CLI (`pull` | `resolve`).
 */
import fs from 'fs';
import path from 'path';
import { DEFAULT_PROD_COOP_SERVER } from '../src/coop/config';
import { getCurrentCopySnapshot } from '../src/feedback/catalog';
import {
  FEEDBACK_TAG_BY_ID,
  isFxFeedbackTargetType,
  isSfxFeedbackTargetType,
  type FeedbackVerdict,
  type ItemFeedbackEntry,
  type ListItemFeedbackResponse,
} from '../src/feedback/protocol';
import { loadLocalEnv } from './lib/loadEnv';
import { mdTable, parseCliFlags } from './lib/posthogFetch';

const VERDICT_RANK: Record<FeedbackVerdict, number> = { delete: 0, needs_work: 1, love: 2, ok: 3 };
const VERDICT_BADGE: Record<FeedbackVerdict, string> = {
  delete: '🗑️ CUT / DELETE', needs_work: '👎 NEEDS WORK', love: '👍 LOVE', ok: '👌 FINE',
};
const TARGET_TYPE_LABEL: Record<string, string> = {
  weapon: 'Base Weapon', evolution: 'Evolution', passive: 'Passive', fighter: 'Base Fighter',
  weapon_fx: 'Weapon FX', board_fx: 'Board FX', weapon_sfx: 'Weapon SFX', board_sfx: 'Board SFX',
};

const resolveServerUrl = (flags: Record<string, string | boolean>) =>
  ((typeof flags.server === 'string' && flags.server) || process.env.TRIOEVO_FEEDBACK_SERVER || DEFAULT_PROD_COOP_SERVER).replace(/\/+$/, '');

function formatMarkdownDigest(data: ListItemFeedbackResponse, serverUrl: string): string {
  const lines = [
    '# TrioEvo Item Feedback Digest', '',
    `- **Source:** \`${serverUrl}/feedback\``,
    `- **Generated:** ${new Date().toISOString()}`,
    `- **Matching Entries:** ${data.totalCount} across ${data.aggregates.length} unique items`, '',
  ];
  if (!data.entries.length) return [...lines, '_No feedback entries matched the current filters._', ''].join('\n');

  lines.push('## Priority Summary', '');
  lines.push(...mdTable(
    ['Type', 'Item', 'Cut', 'Needs Work', 'Love', 'Fine', 'Open', 'Top Tags'],
    ['l', 'l', 'r', 'r', 'r', 'r', 'r', 'l'],
    data.aggregates.map(a => [
      TARGET_TYPE_LABEL[a.targetType] ?? a.targetType,
      `**${a.targetName}** (\`${a.targetId}\`)`,
      a.deleteVotes, a.needsWork, a.love, a.ok, a.openCount,
      a.topTags.map(t => FEEDBACK_TAG_BY_ID[t]?.shortLabel ?? t).join(', ') || '—',
    ]),
  ), '', '## Detailed Feedback Entries', '');

  const sorted = [...data.entries].sort((a, b) => VERDICT_RANK[a.verdict] - VERDICT_RANK[b.verdict] || b.updatedAt - a.updatedAt);
  for (const e of sorted) {
    const currentCopy = getCurrentCopySnapshot(e.targetType, e.targetId);
    const copyChanged = Boolean(e.copySnapshot && currentCopy && e.copySnapshot.trim() !== currentCopy.trim());
    const tagList = e.tags.map(t => `\`${FEEDBACK_TAG_BY_ID[t]?.label ?? t}\``).join(', ');
    const dateStr = new Date(e.updatedAt).toISOString().slice(0, 16).replace('T', ' ');
    const typeLabel = TARGET_TYPE_LABEL[e.targetType] ?? e.targetType;

    lines.push(
      `### ${VERDICT_BADGE[e.verdict]} — [${typeLabel}] ${e.targetName} (\`${e.targetType}:${e.targetId}\`)`,
      `- **ID:** \`${e.id}\` | **Status:** \`${e.status}\` | **Author:** ${e.authorName} (\`${e.playerCode}\`) | **When:** ${dateStr} UTC | **Build:** \`v${e.appVersion || '?'}\` / \`${e.balanceEra || '?'}\``,
    );
    if (tagList) lines.push(`- **Tags:** ${tagList}`);
    if (e.note) lines.push(`- **Note:** ${e.note}`);
    if (e.fightContext) {
      const ctx = e.fightContext;
      const fightParts = [
        ctx.mode, ctx.levelId && `level ${ctx.levelId}`, ctx.floor !== undefined && `floor ${ctx.floor}`,
        ctx.fighter, ctx.damageDealt !== undefined && `${ctx.damageDealt} dmg`,
        ctx.equippedWeapons?.length && `belt: ${ctx.equippedWeapons.join(', ')}`,
      ].filter(Boolean);
      if (fightParts.length) lines.push(`- **Live Fight Context:** ${fightParts.join(' · ')}`);
      const audioParts = [
        ctx.songTitle && ctx.songId ? `${ctx.songTitle} (\`${ctx.songId}\`)` : ctx.songTitle || (ctx.songId ? `\`${ctx.songId}\`` : null),
        ctx.musicPlaying !== undefined ? (ctx.musicPlaying ? 'Music ON' : 'Music OFF') : null,
        ctx.arrangement && `world: \`${ctx.arrangement}\``, ctx.sfxMode && `layer: \`${ctx.sfxMode}\``,
      ].filter(Boolean);
      if (audioParts.length) lines.push(`- **Audio / Song Context:** ${audioParts.join(' · ')}`);
    }
    const label = isSfxFeedbackTargetType(e.targetType) ? 'SFX Recipe' : isFxFeedbackTargetType(e.targetType) ? 'VFX Recipe' : 'Copy';
    if (e.copySnapshot) lines.push(`- **${label} Seen${copyChanged ? ' [CHANGED IN REPO]' : ''}:** ${e.copySnapshot}`);
    if (copyChanged && currentCopy) lines.push(`- **Current Repo ${label}:** ${currentCopy}`);
    if (e.agentReply) lines.push(`- **Agent Resolution${e.resolvedInVersion ? ` (v${e.resolvedInVersion})` : ''}:** ${e.agentReply}`);
    if (e.history?.length) {
      lines.push(`- **Change Ledger (${e.history.length} prior round${e.history.length === 1 ? '' : 's'}):**`);
      for (const h of e.history) {
        const hTags = h.tags.map(t => FEEDBACK_TAG_BY_ID[t]?.shortLabel ?? t).join(', ');
        lines.push(`  - **Round ${h.round}** (v${h.appVersion || '?'} · ${h.verdict}${hTags ? ` · ${hTags}` : ''}): ${h.note ? `"${h.note}"` : '(no note)'} → **AI fixed in v${h.resolvedInVersion || '?'}:** ${h.agentReply || '(no reply)'}`);
      }
    }
    lines.push('');
  }
  return lines.join('\n') + '\n';
}

async function runPull(flags: Record<string, string | boolean>): Promise<void> {
  const serverUrl = resolveServerUrl(flags);
  const adminKey = (process.env.FEEDBACK_ADMIN_KEY || '').trim();
  if (!adminKey) throw new Error('Missing FEEDBACK_ADMIN_KEY in environment or .env. Set it locally and via `wrangler secret put FEEDBACK_ADMIN_KEY`.');
  const params = new URLSearchParams({ status: typeof flags.status === 'string' ? flags.status : 'open' });
  const paramMap = [['type', 'targetType'], ['verdict', 'verdict'], ['author', 'author'], ['era', 'era'], ['targetId', 'targetId'], ['limit', 'limit']] as const;
  for (const [fKey, qKey] of paramMap) if (typeof flags[fKey] === 'string') params.set(qKey, flags[fKey] as string);

  const url = `${serverUrl}/feedback?${params.toString()}`;
  const res = await fetch(url, { headers: { 'X-Admin-Key': adminKey } });
  if (!res.ok) throw new Error(`GET ${url} failed (${res.status}): ${await res.text().catch(() => '')}`);
  const raw = (await res.json()) as ListItemFeedbackResponse;
  const pred = flags.fx ? isFxFeedbackTargetType : flags.sfx ? isSfxFeedbackTargetType : null;
  const entries = pred ? raw.entries.filter(e => pred(e.targetType)) : raw.entries;
  const data: ListItemFeedbackResponse = pred
    ? { entries, aggregates: raw.aggregates.filter(a => pred(a.targetType)), totalCount: entries.length }
    : raw;

  if (flags.json) { console.log(JSON.stringify(data, null, 2)); return; }
  const md = formatMarkdownDigest(data, serverUrl);
  if (flags.write) {
    const outPath = path.resolve(process.cwd(), 'docs/feedback-digest.md');
    fs.writeFileSync(outPath, md, 'utf8');
    console.log(`Wrote ${data.totalCount} feedback entries to ${outPath}`);
  } else {
    console.log(md);
  }
}

async function runResolve(flags: Record<string, string | boolean>): Promise<void> {
  const id = typeof flags.id === 'string' ? flags.id.trim() : '';
  if (!id) throw new Error('Missing required flag: --id <feedbackId>');
  const adminKey = (process.env.FEEDBACK_ADMIN_KEY || '').trim();
  if (!adminKey) throw new Error('Missing FEEDBACK_ADMIN_KEY in environment or .env. Set it locally and via `wrangler secret put FEEDBACK_ADMIN_KEY`.');

  const reply = typeof flags.reply === 'string' ? flags.reply.trim() : '';
  const version = typeof flags.version === 'string' ? flags.version.trim() : '';
  const status = typeof flags.status === 'string' ? flags.status.trim() : 'addressed';
  const url = `${resolveServerUrl(flags)}/feedback/${encodeURIComponent(id)}`;
  const res = await fetch(url, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json', 'X-Admin-Key': adminKey },
    body: JSON.stringify({ status, ...(reply ? { agentReply: reply } : {}), ...(version ? { resolvedInVersion: version } : {}) }),
  });
  if (!res.ok) throw new Error(`PATCH ${url} failed (${res.status}): ${await res.text().catch(() => '')}`);
  const { entry } = (await res.json()) as { entry: ItemFeedbackEntry };
  console.log(`✓ Resolved feedback ${entry.id} (${entry.targetType}:${entry.targetId}) -> ${entry.status}${entry.resolvedInVersion ? ` in v${entry.resolvedInVersion}` : ''}`);
}

async function main(): Promise<void> {
  loadLocalEnv();
  const [cmd, ...rest] = process.argv.slice(2);
  const flags = parseCliFlags(rest);
  if (cmd === 'pull') return runPull(flags);
  if (cmd === 'resolve') return runResolve(flags);
  console.error('Usage: tsx scripts/feedback-cli.ts <pull|resolve> [flags]');
  process.exit(1);
}

main().catch(err => { console.error(err instanceof Error ? err.message : String(err)); process.exit(1); });
