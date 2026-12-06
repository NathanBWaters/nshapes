/**
 * Instant 1-Tap Social Sharing (OS Share Sheet + Real-DOM PNG Card + Clipboard Fallback).
 *
 * Works across Web (Web Share API + real-DOM PNG snapshot via `captureElementPngBlob`
 * + clipboard fallback), iOS, Android (`Share.share`), and Steam/desktop.
 * Zero server image-rendering cost on the client.
 */
import { Platform, Share } from 'react-native';
import { getArmoryWeapon } from '@/adventure/data/armory';
import { copyToClipboard } from '@/utils/clipboard';
import {
  buildFriendInviteUrl,
  buildReplayShareUrl,
} from './client';
import {
  formatClearTime,
  formatFriendCodeDisplay,
  type SocialBuildSnapshot,
  type SocialRunStats,
} from './protocol';
import { captureElementPngBlob } from './videoCapture';

export { captureElementPngBlob };

export interface ShareRunPayload {
  displayName: string;
  mode: 'adventure' | 'summit';
  replayId?: string | null;
  fallbackUrl: string;
  stats: SocialRunStats;
  build: SocialBuildSnapshot;
  serverBaseUrl?: string | null;
  /** Optional mounted React DOM card/stage element to rasterize verbatim via `captureElementPngBlob`. */
  cardElement?: HTMLElement | null;
}

export interface ShareOutcome {
  ok: boolean;
  channel:
    | 'native_share'
    | 'web_share_file'
    | 'web_share'
    | 'download'
    | 'clipboard'
    | 'cancelled'
    | 'failed';
  message: string;
}

export function formatRunShareText(payload: ShareRunPayload): string {
  const { displayName, mode, stats, build, replayId, fallbackUrl, serverBaseUrl } = payload;
  const shareUrl = replayId ? buildReplayShareUrl(replayId, serverBaseUrl) : fallbackUrl;
  const weaponNames = build.weapons
    .slice(0, 4)
    .map(w => getArmoryWeapon(w.id)?.name ?? w.id)
    .join(' · ');

  if (mode === 'summit') {
    const tag = build.dailyDate
      ? `Starfall Summit Daily (${build.dailyDate})`
      : `Starfall Summit${stats.ascension ? ` A${stats.ascension}` : ''}`;
    const outcome = stats.victory ? 'Summit Conquered 👑' : `Act ${stats.act ?? 1} · Floor ${stats.floorsCleared ?? 1}`;
    return [
      `${displayName} · ${tag} · ${outcome}`,
      `${build.fighter} · ${stats.dpm.toLocaleString('en-US')} DPM · Time ${formatClearTime(stats.clearMs)} · Best Hit ${stats.biggestHit.toLocaleString('en-US')}`,
      ...(weaponNames ? [`Build: ${weaponNames}`] : []),
      `Watch replay or beat my run → ${shareUrl}`,
    ].join('\n');
  }

  const stars = '★'.repeat(Math.max(0, Math.min(3, stats.stars))) + '☆'.repeat(Math.max(0, 3 - Math.max(0, Math.min(3, stats.stars))));
  const levelLabel = `${build.levelId ?? ''} ${build.levelName ?? ''}`.trim();
  return [
    `${displayName} · NShapes ${levelLabel} ${stars}`,
    `${build.fighter} · ${stats.dpm.toLocaleString('en-US')} DPM · Time ${formatClearTime(stats.clearMs)} · Best Hit ${stats.biggestHit.toLocaleString('en-US')}`,
    ...(weaponNames ? [`Build: ${weaponNames}`] : []),
    `Watch replay, copy build, or challenge me → ${shareUrl}`,
  ].join('\n');
}

/** Tiny headless fallback badge used ONLY when no live React `cardElement` is mounted. */
async function renderHeadlessFallbackBadgePng(payload: ShareRunPayload): Promise<Blob | null> {
  if (Platform.OS !== 'web' || typeof document === 'undefined') return null;
  try {
    const canvas = document.createElement('canvas');
    canvas.width = 960;
    canvas.height = 420;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;

    ctx.fillStyle = '#1C1917';
    ctx.fillRect(0, 0, 960, 420);
    ctx.fillStyle = '#F4EFE6';
    ctx.fillRect(16, 16, 928, 388);
    ctx.fillStyle = '#1C1917';
    ctx.fillRect(16, 16, 928, 124);
    ctx.fillStyle = '#F5B800';
    ctx.fillRect(16, 136, 928, 6);

    ctx.fillStyle = '#FFE033';
    ctx.font = '900 38px system-ui, -apple-system, sans-serif';
    ctx.fillText(payload.displayName, 44, 76);

    ctx.fillStyle = '#E7E0D5';
    ctx.font = '700 20px system-ui, -apple-system, sans-serif';
    ctx.fillText(
      payload.build.foeName ? `${payload.build.fighter} · vs ${payload.build.foeName}` : payload.build.fighter,
      44,
      114,
    );

    ctx.fillStyle = '#1A1715';
    ctx.font = '900 30px system-ui, -apple-system, sans-serif';
    ctx.fillText(
      `${payload.stats.dpm.toLocaleString('en-US')} DPM  ·  ${formatClearTime(payload.stats.clearMs)}  ·  Peak ${payload.stats.biggestHit.toLocaleString('en-US')}`,
      44,
      226,
    );

    const weapons = payload.build.weapons
      .slice(0, 4)
      .map(w => getArmoryWeapon(w.id)?.name ?? w.id)
      .join(' · ');
    if (weapons) {
      ctx.fillStyle = '#57534E';
      ctx.font = '800 18px system-ui, -apple-system, sans-serif';
      ctx.fillText(weapons, 44, 282);
    }

    ctx.fillStyle = '#0F766E';
    ctx.font = '900 18px system-ui, -apple-system, sans-serif';
    ctx.fillText(
      payload.replayId ? `NShapes · Replay #${payload.replayId}` : 'NShapes · Watch replay & challenge this run!',
      44,
      364,
    );

    return await new Promise<Blob | null>(resolve => {
      canvas.toBlob(blob => resolve(blob), 'image/png');
    });
  } catch {
    return null;
  }
}

/**
 * Produce a PNG snapshot of the run for Web Share Sheet attachments:
 * prefers capturing the actual mounted React DOM card (`payload.cardElement`)
 * via `captureElementPngBlob` (including live `<canvas>` layers), falling back
 * to a lightweight headless badge only when no DOM element is provided.
 */
export async function renderShareCardPngBlob(payload: ShareRunPayload): Promise<Blob | null> {
  if (Platform.OS !== 'web' || typeof document === 'undefined') return null;
  if (payload.cardElement) {
    const domBlob = await captureElementPngBlob(payload.cardElement);
    if (domBlob) return domBlob;
  }
  return await renderHeadlessFallbackBadgePng(payload);
}

/** Open the OS Share Sheet (with real-DOM PNG card when supported) or fall back to clipboard copy. */
export async function shareRunResult(payload: ShareRunPayload): Promise<ShareOutcome> {
  const text = formatRunShareText(payload);
  const url = payload.replayId
    ? buildReplayShareUrl(payload.replayId, payload.serverBaseUrl)
    : payload.fallbackUrl;

  if (Platform.OS === 'web') {
    const nav = typeof navigator !== 'undefined' ? navigator : undefined;
    if (nav && typeof nav.share === 'function') {
      try {
        const png = await renderShareCardPngBlob(payload);
        if (png && typeof File !== 'undefined' && typeof nav.canShare === 'function') {
          const file = new File([png], `nshapes-${payload.replayId ?? 'run'}.png`, { type: 'image/png' });
          if (nav.canShare({ files: [file] })) {
            await nav.share({ title: 'NShapes Run Replay', text, url, files: [file] });
            return { ok: true, channel: 'web_share_file', message: 'Shared card & replay link!' };
          }
        }
        await nav.share({ title: 'NShapes Run Replay', text, url });
        return { ok: true, channel: 'web_share', message: 'Shared replay link!' };
      } catch (err) {
        if (err instanceof Error && err.name === 'AbortError') {
          return { ok: false, channel: 'cancelled', message: 'Share cancelled.' };
        }
      }
    }
    const copied = await copyToClipboard(text);
    return copied
      ? { ok: true, channel: 'clipboard', message: 'Copied share card & replay link!' }
      : { ok: false, channel: 'failed', message: 'Could not copy share link.' };
  }

  try {
    const res = await Share.share({
      title: 'NShapes Run Replay',
      message: text,
      url,
    });
    if (res.action === Share.dismissedAction) {
      return { ok: false, channel: 'cancelled', message: 'Share cancelled.' };
    }
    return { ok: true, channel: 'native_share', message: 'Shared!' };
  } catch {
    const copied = await copyToClipboard(text);
    return copied
      ? { ok: true, channel: 'clipboard', message: 'Copied share card & replay link!' }
      : { ok: false, channel: 'failed', message: 'Could not share right now.' };
  }
}

/** Share a 1-tap Mutual Friend Invite Link via OS Share Sheet (or clipboard fallback). */
export async function shareFriendInvite(params: {
  displayName: string;
  friendCode: string;
}): Promise<ShareOutcome> {
  const url = buildFriendInviteUrl(params.friendCode);
  const prettyCode = formatFriendCodeDisplay(params.friendCode);
  const text = `Add me on NShapes so we can race each other's scores & replays!\nFriend Code: ${prettyCode}\n${url}`;

  if (Platform.OS === 'web') {
    const nav = typeof navigator !== 'undefined' ? navigator : undefined;
    if (nav && typeof nav.share === 'function') {
      try {
        await nav.share({ title: `${params.displayName} invited you to NShapes!`, text, url });
        return { ok: true, channel: 'web_share', message: 'Invite sent!' };
      } catch (err) {
        if (err instanceof Error && err.name === 'AbortError') {
          return { ok: false, channel: 'cancelled', message: 'Invite cancelled.' };
        }
      }
    }
    const copied = await copyToClipboard(text);
    return copied
      ? { ok: true, channel: 'clipboard', message: `Copied invite link (${prettyCode})!` }
      : { ok: false, channel: 'failed', message: 'Could not copy invite link.' };
  }

  try {
    const res = await Share.share({
      title: `${params.displayName} invited you to NShapes!`,
      message: text,
      url,
    });
    if (res.action === Share.dismissedAction) {
      return { ok: false, channel: 'cancelled', message: 'Invite cancelled.' };
    }
    return { ok: true, channel: 'native_share', message: 'Invite sent!' };
  } catch {
    const copied = await copyToClipboard(text);
    return copied
      ? { ok: true, channel: 'clipboard', message: `Copied invite link (${prettyCode})!` }
      : { ok: false, channel: 'failed', message: 'Could not share invite.' };
  }
}

export interface ShareImageBlobOptions {
  title: string;
  text: string;
  fileName: string;
}

/**
 * Share or download a PNG image `Blob` (e.g. Summit Group Photo or Highlight Card).
 *
 * - Mobile Web / supported browsers: uses `navigator.share({ files: [file], title, text })`
 *   when `navigator.canShare({ files: [file] })` is true.
 * - Desktop Web fallback: triggers a clean `<a download>` PNG save.
 * - Native (iOS / Android) fallback: opens the native `Share.share` sheet with title & text
 *   (falling back to clipboard if unavailable).
 */
export async function shareImageBlob(
  blob: Blob,
  options: ShareImageBlobOptions,
): Promise<ShareOutcome> {
  const safeBase = options.fileName.trim().replace(/[^A-Za-z0-9._-]/g, '-') || 'nshapes-photo.png';
  const safeFileName = safeBase.toLowerCase().endsWith('.png') ? safeBase : `${safeBase}.png`;

  if (Platform.OS === 'web') {
    const nav = typeof navigator !== 'undefined' ? navigator : undefined;
    if (
      nav &&
      typeof nav.share === 'function' &&
      typeof nav.canShare === 'function' &&
      typeof File !== 'undefined'
    ) {
      try {
        const file = new File([blob], safeFileName, { type: blob.type || 'image/png' });
        if (nav.canShare({ files: [file] })) {
          await nav.share({
            files: [file],
            title: options.title,
            text: options.text,
          });
          return { ok: true, channel: 'web_share_file', message: 'Shared photo!' };
        }
      } catch (err) {
        if (err instanceof Error && err.name === 'AbortError') {
          return { ok: false, channel: 'cancelled', message: 'Share cancelled.' };
        }
      }
    }

    if (
      typeof document !== 'undefined' &&
      typeof URL !== 'undefined' &&
      typeof URL.createObjectURL === 'function'
    ) {
      try {
        const url = URL.createObjectURL(blob);
        const anchor = document.createElement('a');
        anchor.href = url;
        anchor.download = safeFileName;
        anchor.rel = 'noopener';
        anchor.style.display = 'none';
        document.body?.appendChild(anchor);
        anchor.click();
        anchor.remove();
        const revokeTimer = setTimeout(() => {
          try {
            URL.revokeObjectURL(url);
          } catch {
            // ignore revoke errors
          }
        }, 10_000);
        if (typeof revokeTimer === 'object' && revokeTimer !== null && 'unref' in revokeTimer) {
          (revokeTimer as { unref?: () => void }).unref?.();
        }
        return { ok: true, channel: 'download', message: `Saved ${safeFileName}!` };
      } catch {
        // fall through to failed/clipboard
      }
    }

    const copied = await copyToClipboard(options.text);
    return copied
      ? { ok: true, channel: 'clipboard', message: 'Copied caption to clipboard!' }
      : { ok: false, channel: 'failed', message: 'Could not save or share photo.' };
  }

  try {
    const res = await Share.share({
      title: options.title,
      message: options.text,
    });
    if (res.action === Share.dismissedAction) {
      return { ok: false, channel: 'cancelled', message: 'Share cancelled.' };
    }
    return { ok: true, channel: 'native_share', message: 'Shared!' };
  } catch {
    const copied = await copyToClipboard(options.text);
    return copied
      ? { ok: true, channel: 'clipboard', message: 'Copied caption to clipboard!' }
      : { ok: false, channel: 'failed', message: 'Could not share photo right now.' };
  }
}
