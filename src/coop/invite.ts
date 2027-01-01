/** Bring a friend in: the phone's own share page where there is one, else the link is copied. */
import { Platform, Share } from 'react-native';
import { createCrazyGamesInviteLink, isCrazyGamesBuild } from '@/platform/crazygames';
import { copyToClipboard } from '@/utils/clipboard';
import { coopInviteUrl, SHARE_BASE_URL } from '@/utils/shareLink';

const baseUrl = (): string =>
  Platform.OS === 'web' && typeof window !== 'undefined' && window.location?.origin
    ? `${window.location.origin}${(window.location.pathname || '').replace(/\/+$/, '')}`
    : SHARE_BASE_URL;

export const inviteLink = (code: string, server?: string | null): string =>
  isCrazyGamesBuild() ? createCrazyGamesInviteLink({ coop: code }) ?? '' : coopInviteUrl(code, baseUrl(), server);

/** With a mouse, a copied link is quicker than a share page. */
const sharesByTouch = (): boolean =>
  typeof navigator !== 'undefined' && typeof navigator.share === 'function' && typeof window !== 'undefined' && Boolean(window.matchMedia?.('(pointer: coarse)').matches);

export type InviteSent = 'shared' | 'copied' | 'closed' | 'failed';

export const sendInvite = async (code: string, server?: string | null): Promise<InviteSent> => {
  const url = inviteLink(code, server), text = `Play TrioEvo with me! The code is ${code}`;
  if (Platform.OS !== 'web') {
    try {
      const res = await Share.share({ message: `${text}\n${url}` });
      return res.action === Share.dismissedAction ? 'closed' : 'shared';
    } catch { return (await copyToClipboard(url)) ? 'copied' : 'failed'; }
  }
  if (!isCrazyGamesBuild() && sharesByTouch()) {
    try { await navigator.share({ title: 'TrioEvo', text, url }); return 'shared'; } catch (err) {
      if ((err as { name?: string })?.name === 'AbortError') return 'closed';
    }
  }
  return (await copyToClipboard(url || code)) ? 'copied' : 'failed';
};
