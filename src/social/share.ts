/**
 * Instant 1-Tap Social Sharing (OS Share Sheet + PNG Build/Score Trophy Card + Clipboard Fallback).
 *
 * Works across Web (Web Share API + File PNG + clipboard fallback), iOS, Android
 * (`Share.share`), and Steam/desktop. Zero server image-rendering cost on the client.
 */
import { Platform, Share } from 'react-native';
import { getArmoryWeapon } from '@/adventure/data/armory';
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

export interface ShareRunPayload {
  displayName: string;
  mode: 'adventure' | 'summit';
  replayId?: string | null;
  fallbackUrl: string;
  stats: SocialRunStats;
  build: SocialBuildSnapshot;
  serverBaseUrl?: string | null;
}

export interface ShareOutcome {
  ok: boolean;
  channel: 'native_share' | 'web_share_file' | 'web_share' | 'clipboard' | 'cancelled' | 'failed';
  message: string;
}

async function copyText(text: string): Promise<boolean> {
  try {
    if (Platform.OS === 'web' && typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
    const Clipboard = await import('expo-clipboard');
    if (Clipboard?.setStringAsync) {
      await Clipboard.setStringAsync(text);
      return true;
    }
  } catch {
    // Clipboard unavailable
  }
  return false;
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

/**
 * Render a crisp 1080×600 Storybook-ink PNG Build & Score Trophy Card on Web Canvas
 * for attaching directly to Web Share Sheet or downloading cleanly.
 */
export async function renderShareCardPngBlob(payload: ShareRunPayload): Promise<Blob | null> {
  if (Platform.OS !== 'web' || typeof document === 'undefined') return null;
  try {
    const canvas = document.createElement('canvas');
    canvas.width = 1080;
    canvas.height = 600;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;

    const roundRect = (x: number, y: number, w: number, h: number, r: number) => {
      ctx.beginPath();
      ctx.moveTo(x + r, y);
      ctx.arcTo(x + w, y, x + w, y + h, r);
      ctx.arcTo(x + w, y + h, x, y + h, r);
      ctx.arcTo(x, y + h, x, y, r);
      ctx.arcTo(x, y, x + w, y, r);
      ctx.closePath();
    };

    // Dark framing background
    ctx.fillStyle = '#1C1917';
    ctx.fillRect(0, 0, 1080, 600);

    // Paper card body
    roundRect(22, 22, 1036, 556, 24);
    ctx.fillStyle = '#F4EFE6';
    ctx.fill();
    ctx.lineWidth = 6;
    ctx.strokeStyle = '#1A1715';
    ctx.stroke();

    // Dark onyx hero band
    roundRect(22, 22, 1036, 184, 22);
    ctx.fillStyle = '#1C1917';
    ctx.fill();
    ctx.fillStyle = '#F5B800';
    ctx.fillRect(25, 200, 1030, 7);

    // Header pill
    const headerLabel =
      payload.mode === 'summit'
        ? payload.build.dailyDate
          ? `STARFALL SUMMIT DAILY · ${payload.build.dailyDate}`
          : `STARFALL SUMMIT${payload.stats.ascension ? ` · A${payload.stats.ascension}` : ''}`
        : `ADVENTURE ${payload.build.levelId ?? ''} ${(payload.build.levelName ?? '').toUpperCase()}`.trim();
    ctx.fillStyle = '#FFF7E0';
    ctx.font = '900 18px system-ui, -apple-system, sans-serif';
    ctx.fillText(headerLabel, 56, 72);

    // Player & fighter
    ctx.fillStyle = '#FFE033';
    ctx.font = '900 44px system-ui, -apple-system, sans-serif';
    ctx.fillText(payload.displayName, 56, 134);

    ctx.fillStyle = '#E7E0D5';
    ctx.font = '700 22px system-ui, -apple-system, sans-serif';
    const sub = payload.build.foeName
      ? `${payload.build.fighter} · vs ${payload.build.foeName}`
      : payload.build.fighter;
    ctx.fillText(sub, 56, 174);

    // Stars / Victory badge on right
    ctx.textAlign = 'right';
    ctx.fillStyle = '#F5B800';
    ctx.font = '900 42px system-ui, -apple-system, sans-serif';
    const rightBadge =
      payload.mode === 'adventure'
        ? '★'.repeat(Math.max(0, Math.min(3, payload.stats.stars))) +
          '☆'.repeat(Math.max(0, 3 - Math.max(0, Math.min(3, payload.stats.stars))))
        : payload.stats.victory
          ? 'CONQUERED'
          : `FLOOR ${payload.stats.floorsCleared ?? 1}`;
    ctx.fillText(rightBadge, 1024, 146);
    ctx.textAlign = 'left';

    // 3 Stat Tiles
    const tiles = [
      { label: 'DAMAGE / MIN', value: payload.stats.dpm.toLocaleString('en-US'), color: '#1A1715' },
      { label: 'CLEAR TIME', value: formatClearTime(payload.stats.clearMs), color: '#0F766E' },
      { label: 'BIGGEST HIT', value: payload.stats.biggestHit.toLocaleString('en-US'), color: '#DC2626' },
    ];
    tiles.forEach((tile, idx) => {
      const x = 56 + idx * 334;
      roundRect(x, 238, 304, 154, 18);
      ctx.fillStyle = '#FFFDF5';
      ctx.fill();
      ctx.lineWidth = 4;
      ctx.strokeStyle = '#1A1715';
      ctx.stroke();

      ctx.textAlign = 'center';
      ctx.fillStyle = '#57534E';
      ctx.font = '800 17px system-ui, -apple-system, sans-serif';
      ctx.fillText(tile.label, x + 152, 280);

      ctx.fillStyle = tile.color;
      ctx.font = '900 50px system-ui, -apple-system, sans-serif';
      ctx.fillText(tile.value, x + 152, 348);
    });
    ctx.textAlign = 'left';

    // Build strip
    ctx.fillStyle = '#57534E';
    ctx.font = '900 16px system-ui, -apple-system, sans-serif';
    ctx.fillText('BUILD LOADOUT', 56, 434);

    payload.build.weapons.slice(0, 5).forEach((w, idx) => {
      const x = 56 + idx * 196;
      roundRect(x, 450, 182, 46, 12);
      ctx.fillStyle = '#FFFDF5';
      ctx.fill();
      ctx.lineWidth = 3;
      ctx.strokeStyle = '#1A1715';
      ctx.stroke();

      const label = (getArmoryWeapon(w.id)?.name ?? w.id).slice(0, 16);
      ctx.textAlign = 'center';
      ctx.fillStyle = '#1A1715';
      ctx.font = '800 15px system-ui, -apple-system, sans-serif';
      ctx.fillText(label, x + 91, 479);
    });
    ctx.textAlign = 'left';

    // Footer
    ctx.fillStyle = '#1A1715';
    ctx.font = '900 20px system-ui, -apple-system, sans-serif';
    ctx.fillText('NShapes · Watch replay, copy build, or challenge this seed!', 56, 548);
    if (payload.replayId) {
      ctx.textAlign = 'right';
      ctx.fillStyle = '#0F766E';
      ctx.font = '900 20px system-ui, -apple-system, sans-serif';
      ctx.fillText(`REPLAY #${payload.replayId}`, 1024, 548);
      ctx.textAlign = 'left';
    }

    return await new Promise<Blob | null>(resolve => {
      canvas.toBlob(blob => resolve(blob), 'image/png');
    });
  } catch {
    return null;
  }
}

/** Download the rendered PNG Build & Score card directly on Web. */
export async function downloadShareCardPng(payload: ShareRunPayload): Promise<boolean> {
  if (Platform.OS !== 'web' || typeof document === 'undefined' || typeof URL === 'undefined') return false;
  const blob = await renderShareCardPngBlob(payload);
  if (!blob) return false;
  const objUrl = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = objUrl;
  a.download = `nshapes-${payload.replayId ?? payload.build.levelId ?? 'run'}.png`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(objUrl), 2000);
  return true;
}

/** Open the OS Share Sheet (with PNG card when supported) or fall back to clipboard copy. */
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
    const copied = await copyText(text);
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
    const copied = await copyText(text);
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
    const copied = await copyText(text);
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
    const copied = await copyText(text);
    return copied
      ? { ok: true, channel: 'clipboard', message: `Copied invite link (${prettyCode})!` }
      : { ok: false, channel: 'failed', message: 'Could not share invite.' };
  }
}
