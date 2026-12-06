/**
 * NShapes Item, Visual FX & Sound FX Feedback CLI — Pull & Resolve feedback stored in SocialHub SQLite.
 *
 * Usage:
 *   npm run feedback:pull -- [--status open|addressed|archived|all] [--type weapon|evolution|passive|fighter|weapon_fx|board_fx|weapon_sfx|board_sfx] [--fx] [--sfx] [--verdict delete|needs_work|love|ok] [--author Nathan] [--era E39] [--json] [--write] [--server URL]
 *   npm run feedback:resolve -- --id <feedbackId> --version <0.1.X> --reply "<what changed>" [--status addressed|archived|open] [--server URL]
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

function loadLocalEnv(): void {
  const candidates = ['.env.local', '.env'];
  for (const file of candidates) {
    const full = path.resolve(process.cwd(), file);
    if (!fs.existsSync(full)) continue;
    const raw = fs.readFileSync(full, 'utf8');
    for (const line of raw.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#')) continue;
      const eq = trimmed.indexOf('=');
      if (eq <= 0) continue;
      const key = trimmed.slice(0, eq).trim();
      let val = trimmed.slice(eq + 1).trim();
      if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
        val = val.slice(1, -1);
      }
      if (!process.env[key]) {
        process.env[key] = val;
      }
    }
  }
}

function parseFlags(argv: string[]): Record<string, string | boolean> {
  const out: Record<string, string | boolean> = {};
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (!arg.startsWith('--')) continue;
    const key = arg.slice(2);
    const next = argv[i + 1];
    if (!next || next.startsWith('--')) {
      out[key] = true;
    } else {
      out[key] = next;
      i += 1;
    }
  }
  return out;
}

const VERDICT_RANK: Record<FeedbackVerdict, number> = {
  delete: 0,
  needs_work: 1,
  love: 2,
  ok: 3,
};

const VERDICT_BADGE: Record<FeedbackVerdict, string> = {
  delete: '🗑️ CUT / DELETE',
  needs_work: '👎 NEEDS WORK',
  love: '👍 LOVE',
  ok: '👌 FINE',
};

const TARGET_TYPE_LABEL: Record<string, string> = {
  weapon: 'Base Weapon',
  evolution: 'Evolution',
  passive: 'Passive',
  fighter: 'Base Fighter',
  weapon_fx: 'Weapon FX',
  board_fx: 'Board FX',
  weapon_sfx: 'Weapon SFX',
  board_sfx: 'Board SFX',
};

function formatMarkdownDigest(data: ListItemFeedbackResponse, serverUrl: string): string {
  const lines: string[] = [];
  lines.push('# NShapes Item Feedback Digest');
  lines.push('');
  lines.push(`- **Source:** \`${serverUrl}/feedback\``);
  lines.push(`- **Generated:** ${new Date().toISOString()}`);
  lines.push(`- **Matching Entries:** ${data.totalCount} across ${data.aggregates.length} unique items`);
  lines.push('');

  if (data.entries.length === 0) {
    lines.push('_No feedback entries matched the current filters._');
    return lines.join('\n') + '\n';
  }

  // Consensus overview table (highest priority items first)
  lines.push('## Priority Summary');
  lines.push('');
  lines.push('| Type | Item | Cut | Needs Work | Love | Fine | Open | Top Tags |');
  lines.push('|---|---|---:|---:|---:|---:|---:|---|');
  for (const agg of data.aggregates) {
    const tags = agg.topTags.map(t => FEEDBACK_TAG_BY_ID[t]?.shortLabel ?? t).join(', ') || '—';
    const typeLabel = TARGET_TYPE_LABEL[agg.targetType] ?? agg.targetType;
    lines.push(
      `| ${typeLabel} | **${agg.targetName}** (\`${agg.targetId}\`) | ${agg.deleteVotes} | ${agg.needsWork} | ${agg.love} | ${agg.ok} | ${agg.openCount} | ${tags} |`,
    );
  }
  lines.push('');

  // Detailed entries grouped by verdict priority
  const sorted = [...data.entries].sort((a, b) => {
    const vDiff = VERDICT_RANK[a.verdict] - VERDICT_RANK[b.verdict];
    if (vDiff !== 0) return vDiff;
    return b.updatedAt - a.updatedAt;
  });

  lines.push('## Detailed Feedback Entries');
  lines.push('');
  for (const e of sorted) {
    const currentCopy = getCurrentCopySnapshot(e.targetType, e.targetId);
    const copyChanged = Boolean(e.copySnapshot && currentCopy && e.copySnapshot.trim() !== currentCopy.trim());
    const tagList = e.tags.map(t => `\`${FEEDBACK_TAG_BY_ID[t]?.label ?? t}\``).join(', ');
    const dateStr = new Date(e.updatedAt).toISOString().slice(0, 16).replace('T', ' ');

    const typeLabel = TARGET_TYPE_LABEL[e.targetType] ?? e.targetType;
    lines.push(
      `### ${VERDICT_BADGE[e.verdict]} — [${typeLabel}] ${e.targetName} (\`${e.targetType}:${e.targetId}\`)`,
    );
    lines.push(
      `- **ID:** \`${e.id}\` | **Status:** \`${e.status}\` | **Author:** ${e.authorName} (\`${e.playerCode}\`) | **When:** ${dateStr} UTC | **Build:** \`v${e.appVersion || '?'}\` / \`${e.balanceEra || '?'}\``,
    );
    if (tagList) lines.push(`- **Tags:** ${tagList}`);
    if (e.note) lines.push(`- **Note:** ${e.note}`);
    if (e.fightContext) {
      const ctx = e.fightContext;
      const fightParts = [
        ctx.mode,
        ctx.levelId ? `level ${ctx.levelId}` : null,
        ctx.floor !== undefined ? `floor ${ctx.floor}` : null,
        ctx.fighter,
        ctx.damageDealt !== undefined ? `${ctx.damageDealt} dmg` : null,
        ctx.equippedWeapons?.length ? `belt: ${ctx.equippedWeapons.join(', ')}` : null,
      ].filter(Boolean);
      if (fightParts.length > 0) lines.push(`- **Live Fight Context:** ${fightParts.join(' · ')}`);

      const audioParts = [
        ctx.songTitle && ctx.songId
          ? `${ctx.songTitle} (\`${ctx.songId}\`)`
          : ctx.songTitle || (ctx.songId ? `\`${ctx.songId}\`` : null),
        ctx.musicPlaying !== undefined ? (ctx.musicPlaying ? 'Music ON' : 'Music OFF') : null,
        ctx.arrangement ? `world: \`${ctx.arrangement}\`` : null,
        ctx.sfxMode ? `layer: \`${ctx.sfxMode}\`` : null,
      ].filter(Boolean);
      if (audioParts.length > 0) lines.push(`- **Audio / Song Context:** ${audioParts.join(' · ')}`);
    }
    const snapshotLabel = isSfxFeedbackTargetType(e.targetType)
      ? 'SFX Recipe'
      : isFxFeedbackTargetType(e.targetType)
        ? 'VFX Recipe'
        : 'Copy';
    if (e.copySnapshot) {
      lines.push(`- **${snapshotLabel} Seen${copyChanged ? ' [CHANGED IN REPO]' : ''}:** ${e.copySnapshot}`);
    }
    if (copyChanged && currentCopy) {
      lines.push(`- **Current Repo ${snapshotLabel}:** ${currentCopy}`);
    }
    if (e.agentReply) {
      lines.push(
        `- **Agent Resolution${e.resolvedInVersion ? ` (v${e.resolvedInVersion})` : ''}:** ${e.agentReply}`,
      );
    }
    if (e.history && e.history.length > 0) {
      lines.push(`- **Change Ledger (${e.history.length} prior round${e.history.length === 1 ? '' : 's'}):**`);
      for (const h of e.history) {
        const hTags = h.tags.map(t => FEEDBACK_TAG_BY_ID[t]?.shortLabel ?? t).join(', ');
        lines.push(
          `  - **Round ${h.round}** (v${h.appVersion || '?'} · ${h.verdict}${hTags ? ` · ${hTags}` : ''}): ${h.note ? `"${h.note}"` : '(no note)'} → **AI fixed in v${h.resolvedInVersion || '?'}:** ${h.agentReply || '(no reply)'}`,
        );
      }
    }
    lines.push('');
  }

  return lines.join('\n') + '\n';
}

async function runPull(flags: Record<string, string | boolean>): Promise<void> {
  const serverUrl = (
    (typeof flags.server === 'string' && flags.server) ||
    process.env.NSHAPES_FEEDBACK_SERVER ||
    DEFAULT_PROD_COOP_SERVER
  ).replace(/\/+$/, '');

  const params = new URLSearchParams();
  const status = typeof flags.status === 'string' ? flags.status : 'open';
  params.set('status', status);
  if (typeof flags.type === 'string') params.set('targetType', flags.type);
  if (typeof flags.verdict === 'string') params.set('verdict', flags.verdict);
  if (typeof flags.author === 'string') params.set('author', flags.author);
  if (typeof flags.era === 'string') params.set('era', flags.era);
  if (typeof flags.targetId === 'string') params.set('targetId', flags.targetId);
  if (typeof flags.limit === 'string') params.set('limit', flags.limit);

  const url = `${serverUrl}/feedback?${params.toString()}`;
  const res = await fetch(url);
  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`GET ${url} failed (${res.status}): ${errText}`);
  }
  const rawData = (await res.json()) as ListItemFeedbackResponse;
  const filterPred = flags.fx
    ? isFxFeedbackTargetType
    : flags.sfx
      ? isSfxFeedbackTargetType
      : null;
  const data: ListItemFeedbackResponse = filterPred
    ? {
        entries: rawData.entries.filter(e => filterPred(e.targetType)),
        aggregates: rawData.aggregates.filter(a => filterPred(a.targetType)),
        totalCount: rawData.entries.filter(e => filterPred(e.targetType)).length,
      }
    : rawData;

  if (flags.json) {
    console.log(JSON.stringify(data, null, 2));
    return;
  }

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
  if (!id) {
    throw new Error('Missing required flag: --id <feedbackId>');
  }
  const reply = typeof flags.reply === 'string' ? flags.reply.trim() : '';
  const version = typeof flags.version === 'string' ? flags.version.trim() : '';
  const status = typeof flags.status === 'string' ? flags.status.trim() : 'addressed';
  const adminKey = (process.env.FEEDBACK_ADMIN_KEY || '').trim();
  if (!adminKey) {
    throw new Error(
      'Missing FEEDBACK_ADMIN_KEY in environment or .env. Set it locally and via `wrangler secret put FEEDBACK_ADMIN_KEY`.',
    );
  }

  const serverUrl = (
    (typeof flags.server === 'string' && flags.server) ||
    process.env.NSHAPES_FEEDBACK_SERVER ||
    DEFAULT_PROD_COOP_SERVER
  ).replace(/\/+$/, '');

  const url = `${serverUrl}/feedback/${encodeURIComponent(id)}`;
  const res = await fetch(url, {
    method: 'PATCH',
    headers: {
      'Content-Type': 'application/json',
      'X-Admin-Key': adminKey,
    },
    body: JSON.stringify({
      status,
      ...(reply ? { agentReply: reply } : {}),
      ...(version ? { resolvedInVersion: version } : {}),
    }),
  });
  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`PATCH ${url} failed (${res.status}): ${errText}`);
  }
  const data = (await res.json()) as { entry: ItemFeedbackEntry };
  console.log(
    `✓ Resolved feedback ${data.entry.id} (${data.entry.targetType}:${data.entry.targetId}) -> ${data.entry.status}` +
      (data.entry.resolvedInVersion ? ` in v${data.entry.resolvedInVersion}` : ''),
  );
}

async function main(): Promise<void> {
  loadLocalEnv();
  const [cmd, ...rest] = process.argv.slice(2);
  const flags = parseFlags(rest);

  if (cmd === 'pull') {
    await runPull(flags);
    return;
  }
  if (cmd === 'resolve') {
    await runResolve(flags);
    return;
  }
  console.error('Usage: tsx scripts/feedback-cli.ts <pull|resolve> [flags]');
  process.exit(1);
}

main().catch(err => {
  console.error(err instanceof Error ? err.message : String(err));
  process.exit(1);
});
