/** What your friends call you. Kept on this device; without one you go by your hero's name. */
import { useSyncExternalStore } from 'react';
import { validateUsername } from '@/social/username';
import { storage } from '@/utils/storage';

const KEY = 'trioevo_coop_name_v1';
/** What fits under a hero in a team of four on a small phone. */
export const MY_NAME_MAX = 12;
const listeners = new Set<() => void>();

export const loadMyName = (): string | undefined => {
  try { return storage.getString(KEY)?.trim() || undefined; } catch { return undefined; }
};

/** Returns what is wrong with the name, or null when it was taken. An empty one goes back to the hero's name. */
export const saveMyName = (raw: string): string | null => {
  const name = raw.trim().slice(0, MY_NAME_MAX);
  if (name) {
    const checked = validateUsername(name);
    if (!checked.ok) return checked.reason === 'too_short' ? 'A name has 2 letters or more.' : 'Please use another name.';
  }
  try { if (name) storage.set(KEY, name); else storage.remove(KEY); } catch { /* it still counts for this team */ }
  listeners.forEach(tell => tell());
  return null;
};

export const useMyName = (): string | undefined =>
  useSyncExternalStore(tell => { listeners.add(tell); return () => { listeners.delete(tell); }; }, loadMyName, loadMyName);
