/**
 * Instant 1-Tap Social Sharing (OS Share Sheet + Real-DOM PNG Card + Clipboard Fallback).
 */
import { Platform } from 'react-native';
import { getArmoryWeapon } from '@/adventure/data/armory';
import { copyToClipboard } from '@/utils/clipboard';
import { buildFriendInviteUrl, buildReplayShareUrl } from './client';
import { downloadBlobWeb, shareNativeOrCopy, tryWebShare } from './delivery';
import { formatClearTime, formatFriendCodeDisplay, type SocialBuildSnapshot, type SocialRunStats } from './protocol';
import { captureElementPngBlob } from './videoCapture';

export { captureElementPngBlob };

export interface ShareRunPayload {
  displayName: string; mode: 'adventure' | 'summit'; replayId?: string | null; fallbackUrl: string;
  stats: SocialRunStats; build: SocialBuildSnapshot; serverBaseUrl?: string | null; cardElement?: HTMLElement | null;
}

export interface ShareOutcome {
  ok: boolean;
  channel: 'native_share' | 'web_share_file' | 'web_share' | 'download' | 'clipboard' | 'cancelled' | 'failed';
  message: string;
}

export interface ShareImageBlobOptions { title: string; text: string; fileName: string }

const weaponSummary = (build: SocialBuildSnapshot): string =>
  build.weapons.slice(0, 4).map(w => getArmoryWeapon(w.id)?.name ?? w.id).join(' · ');

export function formatRunShareText(payload: ShareRunPayload): string {
  const { displayName, mode, stats, build, replayId, fallbackUrl, serverBaseUrl } = payload;
  const shareUrl = replayId ? buildReplayShareUrl(replayId, serverBaseUrl) : fallbackUrl;
  const weapons = weaponSummary(build);
  const statsLine = `${build.fighter} · ${stats.dpm.toLocaleString('en-US')} DPM · Time ${formatClearTime(stats.clearMs)} · Best Hit ${stats.biggestHit.toLocaleString('en-US')}`;

  if (mode === 'summit') {
    const tag = build.dailyDate ? `Starfall Summit Daily (${build.dailyDate})` : `Starfall Summit${stats.ascension ? ` A${stats.ascension}` : ''}`;
    const outcome = stats.victory ? 'Summit Conquered 👑' : `Act ${stats.act ?? 1} · Floor ${stats.floorsCleared ?? 1}`;
    return [`${displayName} · ${tag} · ${outcome}`, statsLine, ...(weapons ? [`Build: ${weapons}`] : []), `Watch replay or beat my run → ${shareUrl}`].join('\n');
  }

  const clamped = Math.max(0, Math.min(3, stats.stars));
  const levelLabel = `${build.levelId ?? ''} ${build.levelName ?? ''}`.trim();
  return [
    `${displayName} · TrioEvo ${levelLabel} ${'★'.repeat(clamped)}${'☆'.repeat(3 - clamped)}`,
    statsLine,
    ...(weapons ? [`Build: ${weapons}`] : []),
    `Watch replay, copy build, or challenge me → ${shareUrl}`,
  ].join('\n');
}

async function renderHeadlessFallbackBadgePng(payload: ShareRunPayload): Promise<Blob | null> {
  if (Platform.OS !== 'web' || typeof document === 'undefined') return null;
  try {
    const canvas = document.createElement('canvas');
    canvas.width = 960;
    canvas.height = 420;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    const fill = (c: string, x: number, y: number, w: number, h: number) => { ctx.fillStyle = c; ctx.fillRect(x, y, w, h); };
    const text = (c: string, f: string, s: string, x: number, y: number) => { ctx.fillStyle = c; ctx.font = f; ctx.fillText(s, x, y); };
    const fam = 'system-ui, -apple-system, sans-serif';
    fill('#1C1917', 0, 0, 960, 420);
    fill('#F4EFE6', 16, 16, 928, 388);
    fill('#1C1917', 16, 16, 928, 124);
    fill('#F5B800', 16, 136, 928, 6);
    text('#FFE033', `900 38px ${fam}`, payload.displayName, 44, 76);
    text('#E7E0D5', `700 20px ${fam}`, payload.build.foeName ? `${payload.build.fighter} · vs ${payload.build.foeName}` : payload.build.fighter, 44, 114);
    text('#1A1715', `900 30px ${fam}`, `${payload.stats.dpm.toLocaleString('en-US')} DPM  ·  ${formatClearTime(payload.stats.clearMs)}  ·  Peak ${payload.stats.biggestHit.toLocaleString('en-US')}`, 44, 226);
    const weapons = weaponSummary(payload.build);
    if (weapons) text('#57534E', `800 18px ${fam}`, weapons, 44, 282);
    text('#0F766E', `900 18px ${fam}`, payload.replayId ? `TrioEvo · Replay #${payload.replayId}` : 'TrioEvo · Watch replay & challenge this run!', 44, 364);
    return await new Promise<Blob | null>(resolve => canvas.toBlob(b => resolve(b), 'image/png'));
  } catch { return null; }
}

export async function renderShareCardPngBlob(payload: ShareRunPayload): Promise<Blob | null> {
  if (Platform.OS !== 'web' || typeof document === 'undefined') return null;
  return (payload.cardElement && (await captureElementPngBlob(payload.cardElement))) || renderHeadlessFallbackBadgePng(payload);
}

const copyOutcome = async (text: string, copiedMsg: string, failedMsg: string): Promise<ShareOutcome> =>
  (await copyToClipboard(text)) ? { ok: true, channel: 'clipboard', message: copiedMsg } : { ok: false, channel: 'failed', message: failedMsg };

export async function shareRunResult(payload: ShareRunPayload): Promise<ShareOutcome> {
  const text = formatRunShareText(payload);
  const url = payload.replayId ? buildReplayShareUrl(payload.replayId, payload.serverBaseUrl) : payload.fallbackUrl;
  if (Platform.OS === 'web') {
    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      const png = await renderShareCardPngBlob(payload);
      if (png && typeof File !== 'undefined') {
        const res = await tryWebShare({ title: 'TrioEvo Run Replay', text, url, file: new File([png], `trioevo-${payload.replayId ?? 'run'}.png`, { type: 'image/png' }) });
        if (res === 'shared') return { ok: true, channel: 'web_share_file', message: 'Shared card & replay link!' };
        if (res === 'cancelled') return { ok: false, channel: 'cancelled', message: 'Share cancelled.' };
      }
      const linkRes = await tryWebShare({ title: 'TrioEvo Run Replay', text, url });
      if (linkRes === 'shared') return { ok: true, channel: 'web_share', message: 'Shared replay link!' };
      if (linkRes === 'cancelled') return { ok: false, channel: 'cancelled', message: 'Share cancelled.' };
    }
    return copyOutcome(text, 'Copied share card & replay link!', 'Could not copy share link.');
  }
  return shareNativeOrCopy({
    title: 'TrioEvo Run Replay', text, url, sharedMsg: 'Shared!', cancelledMsg: 'Share cancelled.',
    copiedMsg: 'Copied share card & replay link!', failedMsg: 'Could not share right now.',
  });
}

export async function shareFriendInvite(params: { displayName: string; friendCode: string }): Promise<ShareOutcome> {
  const url = buildFriendInviteUrl(params.friendCode);
  const prettyCode = formatFriendCodeDisplay(params.friendCode);
  const text = `Add me on TrioEvo so we can race each other's scores & replays!\nFriend Code: ${prettyCode}\n${url}`;
  const title = `${params.displayName} invited you to TrioEvo!`;
  if (Platform.OS === 'web') {
    const res = await tryWebShare({ title, text, url });
    if (res === 'shared') return { ok: true, channel: 'web_share', message: 'Invite sent!' };
    if (res === 'cancelled') return { ok: false, channel: 'cancelled', message: 'Invite cancelled.' };
    return copyOutcome(text, `Copied invite link (${prettyCode})!`, 'Could not copy invite link.');
  }
  return shareNativeOrCopy({
    title, text, url, sharedMsg: 'Invite sent!', cancelledMsg: 'Invite cancelled.',
    copiedMsg: `Copied invite link (${prettyCode})!`, failedMsg: 'Could not share invite.',
  });
}

export async function shareImageBlob(blob: Blob, options: ShareImageBlobOptions): Promise<ShareOutcome> {
  const safeBase = options.fileName.trim().replace(/[^A-Za-z0-9._-]/g, '-') || 'trioevo-photo.png';
  const safeFileName = safeBase.toLowerCase().endsWith('.png') ? safeBase : `${safeBase}.png`;
  if (Platform.OS === 'web') {
    if (typeof File !== 'undefined') {
      const res = await tryWebShare({ title: options.title, text: options.text, file: new File([blob], safeFileName, { type: blob.type || 'image/png' }) });
      if (res === 'shared') return { ok: true, channel: 'web_share_file', message: 'Shared photo!' };
      if (res === 'cancelled') return { ok: false, channel: 'cancelled', message: 'Share cancelled.' };
    }
    if (downloadBlobWeb(blob, safeFileName, 10_000)) return { ok: true, channel: 'download', message: `Saved ${safeFileName}!` };
    return copyOutcome(options.text, 'Copied caption to clipboard!', 'Could not save or share photo.');
  }
  return shareNativeOrCopy({
    title: options.title, text: options.text, sharedMsg: 'Shared!', cancelledMsg: 'Share cancelled.',
    copiedMsg: 'Copied caption to clipboard!', failedMsg: 'Could not share photo right now.',
  });
}
