/** Customizable desktop keyboard keybindings (MMKV-persisted per profile). */
import { useEffect, useState } from 'react';
import { storage } from '@/utils/storage';
import { hasMmkv, safeStorageRemove } from '@/utils/storageHelpers';
import { safeStorageSetWithRescue } from '@/utils/storageQuota';

export const KEYBINDINGS_STORAGE_PREFIX = 'trioevo_keybindings_v1';

export type CardSlotAction =
  | 'card_0' | 'card_1' | 'card_2' | 'card_3' | 'card_4' | 'card_5'
  | 'card_6' | 'card_7' | 'card_8' | 'card_9' | 'card_10' | 'card_11'
  | 'card_12' | 'card_13' | 'card_14' | 'card_15' | 'card_16' | 'card_17';

export type UtilityAction = 'confirm' | 'cancel' | 'hint' | 'retry' | 'sacrifice' | 'clear' | 'nav_up' | 'nav_down' | 'nav_left' | 'nav_right';
export type KeyAction = CardSlotAction | UtilityAction;
export type KeybindingsMap = Record<KeyAction, string[]>;
export type KeybindingPresetId = 'standard' | 'numeric' | 'spatial';

export const CARD_SLOT_ACTIONS: readonly CardSlotAction[] = Array.from({ length: 18 }, (_, i) => `card_${i}` as CardSlotAction);
export const UTILITY_ACTIONS: readonly UtilityAction[] = ['confirm', 'cancel', 'hint', 'retry', 'sacrifice', 'clear', 'nav_up', 'nav_down', 'nav_left', 'nav_right'] as const;
export const ALL_KEY_ACTIONS: readonly KeyAction[] = [...UTILITY_ACTIONS, ...CARD_SLOT_ACTIONS];

export interface KeyActionMeta { action: KeyAction; label: string; shortLabel: string; description: string; group: 'menu' | 'battle' | 'board'; }

const mkMeta = (action: KeyAction, label: string, shortLabel: string, description: string, group: KeyActionMeta['group']): [KeyAction, KeyActionMeta] =>
  [action, { action, label, shortLabel, description, group }];

export const KEY_ACTION_META: Readonly<Record<KeyAction, KeyActionMeta>> = Object.fromEntries([
  mkMeta('confirm', 'Confirm / Play', 'Confirm', 'Mash-to-play, open frontier fight, confirm modals & claim unlocks', 'menu'),
  mkMeta('cancel', 'Pause / Back', 'Back', 'Pause live battles or close the topmost modal/sheet', 'menu'),
  mkMeta('hint', 'Hint', 'Hint', 'Highlight a card from a valid Match when hints are available', 'battle'),
  mkMeta('retry', 'Instant Retry', 'Retry', 'Restart immediately from Defeat Overlay or Results', 'battle'),
  mkMeta('sacrifice', 'Swap 1♥ (Redraw)', 'Swap 1♥', 'Spend 1 heart to sweep clogged cards and deal fresh ones', 'battle'),
  mkMeta('clear', 'Clear Selection', 'Clear', 'Deselect all currently picked cards on the board', 'battle'),
  mkMeta('nav_up', 'Move Up', 'Up', 'Navigate upward in menus and pickers', 'menu'),
  mkMeta('nav_down', 'Move Down', 'Down', 'Navigate downward in menus and pickers', 'menu'),
  mkMeta('nav_left', 'Move Left', 'Left', 'Navigate left in menus and pickers', 'menu'),
  mkMeta('nav_right', 'Move Right', 'Right', 'Navigate right in menus and pickers', 'menu'),
  ...CARD_SLOT_ACTIONS.map((a, i) => mkMeta(a, `Card ${i + 1} (Row ${Math.floor(i / 3) + 1}, Col ${(i % 3) + 1})`, `Card ${i + 1}`, `Toggle card slot ${i + 1}`, 'board')),
]) as Record<KeyAction, KeyActionMeta>;

const BASE_UTILITY_BINDINGS: Record<UtilityAction, string[]> = {
  confirm: ['Enter', ' '], cancel: ['Escape'], hint: ['h'], retry: ['r'], sacrifice: ['j'],
  clear: ['Backspace'], nav_up: ['ArrowUp'], nav_down: ['ArrowDown'], nav_left: ['ArrowLeft'], nav_right: ['ArrowRight'],
};

const buildCardBindings = (
  slots: readonly string[][],
  utilityOverrides?: Partial<Record<UtilityAction, string[]>>
): Readonly<KeybindingsMap> => ({
  ...BASE_UTILITY_BINDINGS,
  ...utilityOverrides,
  ...(Object.fromEntries(CARD_SLOT_ACTIONS.map((a, i) => [a, slots[i]])) as Record<CardSlotAction, string[]>),
});

export const DEFAULT_KEYBINDINGS: Readonly<KeybindingsMap> = buildCardBindings([
  ['1', 'q'], ['2', 'w'], ['3', 'e'], ['4', 'a'], ['5', 's'], ['6', 'd'],
  ['7', 'z'], ['8', 'x'], ['9', 'c'], ['0'], ['-'], ['='], ['t'], ['y'], ['u'], ['f'], ['g'], ['v'],
]);

export const KEYBINDING_PRESETS: Readonly<Record<KeybindingPresetId, Readonly<KeybindingsMap>>> = {
  standard: DEFAULT_KEYBINDINGS,
  numeric: buildCardBindings([...'1234567890-=[]\\;\'/'].map(k => [k])),
  spatial: buildCardBindings([...'qweasdzxcrtyfghvbn'].map(k => [k]), {
    hint: ['i'],
    retry: ['o'],
    sacrifice: ['j'],
  }),
};

const SPECIAL_KEY_CANONICAL: Record<string, string> = {
  enter: 'Enter', return: 'Enter', escape: 'Escape', esc: 'Escape', space: ' ', spacebar: ' ', ' ': ' ',
  backspace: 'Backspace', delete: 'Delete', del: 'Delete', tab: 'Tab',
  arrowup: 'ArrowUp', arrowdown: 'ArrowDown', arrowleft: 'ArrowLeft', arrowright: 'ArrowRight',
};
const SPECIAL_KEY_LABELS: Record<string, string> = {
  ' ': 'SPACE', Enter: 'ENTER', Escape: 'ESC', Backspace: 'BKSP', Delete: 'DEL', Tab: 'TAB',
  ArrowUp: 'UP', ArrowDown: 'DOWN', ArrowLeft: 'LEFT', ArrowRight: 'RIGHT',
};
const IGNORED_MODIFIER_KEYS = new Set(['Shift', 'Control', 'Alt', 'Meta', 'CapsLock', 'NumLock', 'ScrollLock', 'Dead', 'Unidentified']);

export const isModifierOnlyKey = (raw: string): boolean => IGNORED_MODIFIER_KEYS.has(raw);

export const normalizeKey = (raw: string): string => {
  if (raw === ' ') return ' ';
  const trimmed = raw.trim();
  if (!trimmed) return raw === '' ? '' : ' ';
  return SPECIAL_KEY_CANONICAL[trimmed.toLowerCase()] ?? (trimmed.length === 1 ? trimmed.toLowerCase() : trimmed);
};

export const formatKeyLabel = (raw: string): string => { const k = normalizeKey(raw); return SPECIAL_KEY_LABELS[k] ?? k.toUpperCase(); };
export const formatActionKeys = (keys: readonly string[]): string => (!keys?.length ? 'UNBOUND' : keys.map(formatKeyLabel).join(' / '));
export const cloneKeybindings = (source: Readonly<KeybindingsMap>): KeybindingsMap =>
  Object.fromEntries(ALL_KEY_ACTIONS.map(a => [a, [...(source[a] ?? DEFAULT_KEYBINDINGS[a])]])) as KeybindingsMap;

const sanitizeKeyList = (raw: unknown, fallback: readonly string[]): string[] => {
  if (!Array.isArray(raw)) return [...fallback];
  const seen = new Set<string>(), clean: string[] = [];
  for (const item of raw) {
    if (typeof item !== 'string') continue;
    const norm = normalizeKey(item);
    if (norm && !isModifierOnlyKey(norm) && !seen.has(norm)) { seen.add(norm); clean.push(norm); }
  }
  return clean;
};

const hydrateKeybindings = (raw: unknown): KeybindingsMap =>
  !raw || typeof raw !== 'object' || Array.isArray(raw)
    ? cloneKeybindings(DEFAULT_KEYBINDINGS)
    : (Object.fromEntries(ALL_KEY_ACTIONS.map(a => [a, sanitizeKeyList((raw as Record<string, unknown>)[a], DEFAULT_KEYBINDINGS[a])])) as KeybindingsMap);

const storageKeyForProfile = (profileId = 'default'): string =>
  profileId === 'default' ? KEYBINDINGS_STORAGE_PREFIX : `${KEYBINDINGS_STORAGE_PREFIX}:${profileId}`;

type KeybindingsListener = (map: KeybindingsMap) => void;
const listenersByProfile = new Map<string, Set<KeybindingsListener>>();
const memoryFallbackByProfile = new Map<string, KeybindingsMap>();
const writeFailedProfiles = new Set<string>();

const notifyProfileListeners = (profileId: string, map: KeybindingsMap) => {
  listenersByProfile.get(profileId)?.forEach(fn => { try { fn(cloneKeybindings(map)); } catch { /* ignore */ } });
};

export const matchesAction = (rawKey: string, action: KeyAction, map: Readonly<KeybindingsMap> = KeybindingsStorage.get()): boolean => {
  const key = normalizeKey(rawKey);
  return Boolean(key && map[action]?.includes(key));
};

export const cardIndexForKey = (rawKey: string, map: Readonly<KeybindingsMap> = KeybindingsStorage.get()): number | null => {
  const key = normalizeKey(rawKey);
  if (!key) return null;
  const idx = CARD_SLOT_ACTIONS.findIndex(a => map[a]?.includes(key));
  return idx >= 0 ? idx : null;
};

export const getDuplicateKeyMap = (map: Readonly<KeybindingsMap>): Record<string, KeyAction[]> => {
  const byKey = new Map<string, KeyAction[]>();
  for (const action of ALL_KEY_ACTIONS) {
    for (const k of map[action] ?? []) byKey.set(k, [...(byKey.get(k) ?? []), action]);
  }
  return Object.fromEntries([...byKey.entries()].filter(([, actions]) => actions.length > 1));
};

const getFallbackMap = (profileId: string): KeybindingsMap => cloneKeybindings(memoryFallbackByProfile.get(profileId) ?? DEFAULT_KEYBINDINGS);
const updateProfile = (profileId: string, mutate: (cur: KeybindingsMap) => void): KeybindingsMap => {
  const cur = KeybindingsStorage.get(profileId);
  mutate(cur);
  return KeybindingsStorage.set(cur, profileId);
};

export const KeybindingsStorage = {
  get: (profileId = 'default'): KeybindingsMap => {
    if (hasMmkv(storage, 'string') && !writeFailedProfiles.has(profileId)) {
      try {
        const raw = storage.getString(storageKeyForProfile(profileId));
        return raw ? hydrateKeybindings(JSON.parse(raw)) : cloneKeybindings(DEFAULT_KEYBINDINGS);
      } catch { return getFallbackMap(profileId); }
    }
    return getFallbackMap(profileId);
  },
  set: (map: Readonly<KeybindingsMap>, profileId = 'default'): KeybindingsMap => {
    const clean = hydrateKeybindings(map);
    memoryFallbackByProfile.set(profileId, clean);
    if (hasMmkv(storage, 'string')) {
      const res = safeStorageSetWithRescue(storage, storageKeyForProfile(profileId), JSON.stringify(clean));
      if (res.ok) writeFailedProfiles.delete(profileId);
      else writeFailedProfiles.add(profileId);
    }
    notifyProfileListeners(profileId, clean);
    return cloneKeybindings(clean);
  },
  reload: (profileId = 'default'): KeybindingsMap => {
    writeFailedProfiles.delete(profileId);
    const next = KeybindingsStorage.get(profileId);
    memoryFallbackByProfile.set(profileId, next);
    notifyProfileListeners(profileId, next);
    return cloneKeybindings(next);
  },
  bindAction: (action: KeyAction, rawKey: string, opts?: { mode?: 'replace' | 'add'; profileId?: string }): KeybindingsMap => {
    const profileId = opts?.profileId ?? 'default', norm = normalizeKey(rawKey);
    if (!norm || isModifierOnlyKey(norm)) return KeybindingsStorage.get(profileId);
    return updateProfile(profileId, cur => {
      if (opts?.mode === 'add') { if (!(cur[action] ?? []).includes(norm)) cur[action] = [...(cur[action] ?? []), norm]; }
      else cur[action] = [norm];
    });
  },
  unbindKey: (action: KeyAction, rawKey: string, profileId = 'default'): KeybindingsMap =>
    updateProfile(profileId, cur => { const norm = normalizeKey(rawKey); cur[action] = (cur[action] ?? []).filter(k => k !== norm); }),
  unbindAction: (action: KeyAction, profileId = 'default'): KeybindingsMap =>
    updateProfile(profileId, cur => { cur[action] = []; }),
  swapConfirmCancel: (profileId = 'default'): KeybindingsMap =>
    updateProfile(profileId, cur => { [cur.confirm, cur.cancel] = [[...cur.cancel], [...cur.confirm]]; }),
  applyPreset: (preset: KeybindingPresetId, profileId = 'default'): KeybindingsMap => KeybindingsStorage.set(KEYBINDING_PRESETS[preset], profileId),
  reset: (profileId = 'default'): KeybindingsMap => {
    const defaults = cloneKeybindings(DEFAULT_KEYBINDINGS);
    memoryFallbackByProfile.delete(profileId);
    if (hasMmkv(storage, 'string')) safeStorageRemove(storage, storageKeyForProfile(profileId));
    notifyProfileListeners(profileId, defaults);
    return defaults;
  },
  subscribe: (listener: KeybindingsListener, profileId = 'default'): (() => void) => {
    let set = listenersByProfile.get(profileId);
    if (!set) listenersByProfile.set(profileId, (set = new Set()));
    set.add(listener);
    return () => { set?.delete(listener); if (set && set.size === 0) listenersByProfile.delete(profileId); };
  },
};

export const useKeybindings = (profileId = 'default'): KeybindingsMap => {
  const [map, setMap] = useState<KeybindingsMap>(() => KeybindingsStorage.get(profileId));
  useEffect(() => { setMap(KeybindingsStorage.get(profileId)); return KeybindingsStorage.subscribe(setMap, profileId); }, [profileId]);
  return map;
};

let keyboardActive = false;
const keyboardActiveListeners = new Set<(active: boolean) => void>();
export const markKeyboardActive = (active = true): void => {
  if (keyboardActive === active) return;
  keyboardActive = active;
  keyboardActiveListeners.forEach(fn => { try { fn(active); } catch { /* ignore */ } });
};
export const useKeyboardActive = (): boolean => {
  const [active, setActive] = useState<boolean>(() => keyboardActive);
  useEffect(() => { setActive(keyboardActive); keyboardActiveListeners.add(setActive); return () => { keyboardActiveListeners.delete(setActive); }; }, []);
  return active;
};
