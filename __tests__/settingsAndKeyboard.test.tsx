/**
 * Wave 5 Lane C verification suite covering [UI-21] SettingsSheet/PauseAudioPills,
 * [UI-23] Keybindings/useKeyboardNav/KeybindingSheet, and [UI-18] MainMenu hierarchy.
 */
import React from 'react';
import { Linking, StyleSheet, View } from 'react-native';
import { act, cleanup, fireEvent, render } from '@testing-library/react-native';
import { FightEffectsStorage, PauseAudioPills, SettingsSheet } from '@/components/SettingsSheet';
import { TextSizeStorage } from '@/utils/textSizeStorage';
import KeybindingSheet from '@/components/KeybindingSheet';
import MainMenu, { UNIFIED_ELEVATOR_PITCH } from '@/components/MainMenu';
import AdventureMode from '@/adventure/AdventureMode';
import UnlockReveal from '@/adventure/components/UnlockReveal';
import FriendRescueModal from '@/adventure/components/FriendRescueModal';
import DefeatOverlay from '@/adventure/components/DefeatOverlay';
import StoryEndingModal from '@/adventure/components/StoryEndingModal';
import { cardIndexForKey, DEFAULT_KEYBINDINGS, formatActionKeys, getDuplicateKeyMap, KEYBINDING_PRESETS, KeybindingsStorage, matchesAction } from '@/utils/keybindings';
import { __resetKeyboardNavForTests, getKeyboardNavStackSize, KEY_PRIORITY, useKeyboardNav } from '@/hooks/useKeyboardNav';
import { HapticsStorage } from '@/utils/hapticsStorage';
import { ScreenFlashStorage, ScreenShakeStorage } from '@/utils/fxSettingsStorage';
import { ColorblindStorage, MusicStorage, SoundStorage, storage } from '@/utils/storage';
import { applyLevelResult, createNewSave } from '@/adventure/progress';
import { loadAdventureSave, writeAdventureSave } from '@/adventure/save';
import { encodeFullSaveBackup } from '@/adventure/saveShare';
import { createRun } from '@/adventure/engine/run';
import { getLevel } from '@/adventure/data/levels';
import { getMapKey } from '@/adventure/data/mapKeys';
import { createInitialSpireMeta, resetSpireStorage } from '@/spire/save';
import { withWebKeyEnv, type WebKeyEnv } from './testUtils/audioFxTestHarness';
import { wrapSafeArea as wrap } from './testUtils/mockPresets';

jest.mock('@react-native-async-storage/async-storage', () => require('./testUtils/mockPresets').mockAsyncStorage());
jest.mock('react-native-svg', () => require('./testUtils/mockPresets').mockSvgProxy());
jest.mock('@/components/Icon', () => require('./testUtils/mockPresets').mockIconView());
jest.mock('@/components/fighters', () => require('./testUtils/mockPresets').mockFighterView());
jest.mock('@/components/enemies', () => require('./testUtils/mockPresets').mockEnemyView());
jest.mock('@/components/weapons', () => require('./testUtils/mockPresets').mockWeaponView());

const mockBandPlayScreenMusic = jest.fn();
const mockBandStop = jest.fn();
const mockSetMusicEnabled = jest.fn();
const mockSetSfxOverride = jest.fn();

jest.mock('@/audio', () => {
  const band = new Proxy(
    { inFight: false, current: 'title', playScreenMusic: (...a: unknown[]) => mockBandPlayScreenMusic(...a), stop: (...a: unknown[]) => mockBandStop(...a) },
    { get(t, key: string) { return key in t ? (t as Record<string, unknown>)[key] : () => undefined; } }
  );
  return { sfx: () => undefined, music: band, band, setMusicEnabled: (...a: unknown[]) => mockSetMusicEnabled(...a), setSfxOverride: (...a: unknown[]) => mockSetSfxOverride(...a) };
});

const noop = () => {};
const sendKey = (win: WebKeyEnv, key: string, advanceMs?: number) => act(() => {
  win.dispatchKey(key);
  if (advanceMs) jest.advanceTimersByTime(advanceMs);
});

describe('Wave 5 Lane C — Menu Hierarchy, Global Settings & Desktop Keyboard Controls', () => {
  beforeEach(() => {
    storage.clearAll(); resetSpireStorage(); writeAdventureSave(createNewSave()); KeybindingsStorage.reset();
    FightEffectsStorage.set(true); TextSizeStorage.set('normal'); HapticsStorage.set(true);
    ScreenShakeStorage.set(true); ScreenFlashStorage.set(true); ColorblindStorage.set(false);
    __resetKeyboardNavForTests(); jest.clearAllMocks();
  });
  afterEach(() => { cleanup(); __resetKeyboardNavForTests(); jest.useRealTimers(); });

  describe('[UI-21] Unified SettingsSheet, OptionsMenu wrapper & PauseAudioPills', () => {
    it('toggles Music, SFX, Haptics, Fight Effects, Screen Shake, Screen Flash & Text Size cleanly', () => {
      const [onReplay, onClose] = [jest.fn(), jest.fn()];
      const view = render(wrap(<SettingsSheet visible onClose={onClose} onReplayWalkthrough={onReplay} />));
      const closeStyle = StyleSheet.flatten(view.getByTestId('options-close').props.style);
      expect(closeStyle.minWidth >= 44 && closeStyle.minHeight >= 44).toBe(true);

      for (const [id, read] of [
        ['options-music-toggle', () => MusicStorage.get()], ['options-sfx-toggle', () => SoundStorage.get()],
        ['options-haptics-toggle', () => HapticsStorage.get()], ['options-effects-toggle', () => FightEffectsStorage.get()],
        ['options-shake-toggle', () => ScreenShakeStorage.get()], ['options-flash-toggle', () => ScreenFlashStorage.get()],
      ] as [string, () => boolean][]) { fireEvent.press(view.getByTestId(id)); expect(read()).toBe(false); }
      expect(mockSetMusicEnabled).toHaveBeenCalledWith(false);

      fireEvent.press(view.getByTestId('options-text-size-large'));
      expect([TextSizeStorage.get(), view.getByTestId('options-text-size-large').props.accessibilityState?.selected]).toEqual(['large', true]);
      fireEvent.press(view.getByTestId('options-replay-walkthrough'));
      expect([onClose.mock.calls.length, onReplay.mock.calls.length]).toEqual([1, 1]);
    });

    it('updates live 3-card Colorblind preview across White, Blueprint Mist & Charcoal instantly', () => {
      const view = render(wrap(<SettingsSheet visible onClose={noop} />));
      expect(view.getByTestId('settings-colorblind-preview')).toBeTruthy();
      for (const label of ['White · Orange', 'Mist · Blue', 'Charcoal · Purple']) expect(view.getByText(label)).toBeTruthy();
      expect(view.queryAllByTestId('card-colorblind-badge')).toHaveLength(0);

      fireEvent.press(view.getByTestId('options-colorblind-toggle'));
      expect(ColorblindStorage.get()).toBe(true);
      for (const code of ['W · O', 'M · B', 'D · P']) expect(view.getByText(code)).toBeTruthy();
      expect([view.getAllByTestId('card-colorblind-badge').length, view.getAllByTestId('card-bg-code-badge').length]).toEqual([3, 3]);
    });

    it('renders <PauseAudioPills> with 1-tap Music, SFX, Haptics toggles and All Settings launcher', () => {
      const [onOpenAllSettings, onMusicChange] = [jest.fn(), jest.fn()];
      const view = render(wrap(<PauseAudioPills onOpenAllSettings={onOpenAllSettings} onMusicChange={onMusicChange} />));
      fireEvent.press(view.getByTestId('pause-toggle-music'));
      fireEvent.press(view.getByTestId('pause-toggle-sfx'));
      fireEvent.press(view.getByTestId('pause-toggle-haptics'));
      fireEvent.press(view.getByTestId('pause-all-settings'));
      expect([MusicStorage.get(), SoundStorage.get(), HapticsStorage.get(), onOpenAllSettings.mock.calls.length]).toEqual([false, false, false, 1]);
      expect(onMusicChange).toHaveBeenCalledWith(false);
    });

    it('opens built-in fallback SettingsSheet from <PauseAudioPills> when onOpenAllSettings is omitted', () => {
      const standalone = render(wrap(<PauseAudioPills />));
      fireEvent.press(standalone.getByTestId('pause-all-settings'));
      expect(standalone.getByTestId('settings-sheet')).toBeTruthy();
    });
  });

  describe('[UI-23] Keybindings persistence, duplicates, swap, z-priority stack & KeybindingSheet', () => {
    it('supports collision-free default & preset bindings, per-profile MMKV storage, duplicate bindings & confirm/cancel swap', () => {
      expect(['1', 'q', 'Q', '9', 'c', '0', '-', '='].map(k => cardIndexForKey(k))).toEqual([0, 0, 0, 8, 8, 9, 10, 11]);
      expect(getDuplicateKeyMap(DEFAULT_KEYBINDINGS)).toEqual({});
      expect(getDuplicateKeyMap(KEYBINDING_PRESETS.numeric)).toEqual({});
      expect(getDuplicateKeyMap(KEYBINDING_PRESETS.spatial)).toEqual({});
      for (const [key, action] of [['Enter', 'confirm'], [' ', 'confirm'], ['Escape', 'cancel'], ['h', 'hint'], ['R', 'retry'], ['j', 'sacrifice'], ['s', 'card_4']] as const) {
        expect(matchesAction(key, action)).toBe(true);
      }
      expect(matchesAction('s', 'sacrifice')).toBe(false);
      expect(matchesAction('s', 'card_4', KEYBINDING_PRESETS.spatial)).toBe(true);
      expect(matchesAction('r', 'card_9', KEYBINDING_PRESETS.spatial)).toBe(true);
      expect(matchesAction('h', 'card_14', KEYBINDING_PRESETS.spatial)).toBe(true);
      expect(matchesAction('i', 'hint', KEYBINDING_PRESETS.spatial)).toBe(true);
      expect(matchesAction('o', 'retry', KEYBINDING_PRESETS.spatial)).toBe(true);
      expect(matchesAction('j', 'sacrifice', KEYBINDING_PRESETS.spatial)).toBe(true);
      const afterDupe = KeybindingsStorage.bindAction('retry', 'h');
      expect([afterDupe.hint.includes('h'), afterDupe.retry.includes('h')]).toEqual([true, true]);
      expect(getDuplicateKeyMap(afterDupe).h).toEqual(expect.arrayContaining(['hint', 'retry']));

      const swapped = KeybindingsStorage.swapConfirmCancel();
      expect([swapped.confirm, swapped.cancel, KeybindingsStorage.get('profile-b')]).toEqual([['Escape'], ['Enter', ' '], DEFAULT_KEYBINDINGS]);
      const reset = KeybindingsStorage.reset();
      expect([reset, formatActionKeys(reset.confirm)]).toEqual([DEFAULT_KEYBINDINGS, 'ENTER / SPACE']);
    });

    it('enforces global modal z-priority capture, ignores editable inputs & cleans up window listeners', () => {
      withWebKeyEnv(win => {
        const [screenConfirm, modalConfirm, modalCancel] = [jest.fn(), jest.fn(), jest.fn()];
        const Harness = ({ modalOpen }: { modalOpen: boolean }) => {
          useKeyboardNav({ enabled: true, priority: KEY_PRIORITY.SCREEN, onConfirm: screenConfirm });
          useKeyboardNav({ enabled: modalOpen, priority: KEY_PRIORITY.MODAL, onConfirm: modalConfirm, onCancel: modalCancel });
          return <View />;
        };
        const view = render(<Harness modalOpen={false} />);
        expect([getKeyboardNavStackSize(), win.listenerCount('keydown')]).toEqual([1, 1]);

        act(() => {
          win.dispatchKey('Enter', { target: { tagName: 'INPUT' } });
          win.dispatchKey('Enter', { target: { tagName: 'TEXTAREA' } });
          win.dispatchKey('Enter', { ctrlKey: true });
        });
        expect(screenConfirm).not.toHaveBeenCalled();

        sendKey(win, 'Enter');
        expect(screenConfirm).toHaveBeenCalledTimes(1);

        view.rerender(<Harness modalOpen />);
        expect(getKeyboardNavStackSize()).toBe(2);
        act(() => { win.dispatchKey('Enter'); win.dispatchKey('Escape'); });
        expect([screenConfirm.mock.calls.length, modalConfirm.mock.calls.length, modalCancel.mock.calls.length]).toEqual([1, 1, 1]);

        view.unmount();
        expect([getKeyboardNavStackSize(), win.listenerCount('keydown')]).toEqual([0, 0]);
      });
    });

    it('KeybindingSheet binds keys from visual diagram & action rows, allows duplicates, swaps Confirm/Cancel & resets', () => {
      withWebKeyEnv(win => {
        const onClose = jest.fn();
        const view = render(wrap(<KeybindingSheet visible onClose={onClose} />));
        expect(view.getByTestId('keybinding-visual-diagram')).toBeTruthy();

        fireEvent.press(view.getByTestId('keybinding-diagram-card_0'));
        expect(view.getByTestId('keybinding-listening-banner')).toBeTruthy();
        sendKey(win, 'k');
        expect([KeybindingsStorage.get().card_0, Boolean(view.getByTestId('keybinding-status'))]).toEqual([['k'], true]);

        fireEvent.press(view.getByTestId('keybinding-mode-add'));
        fireEvent.press(view.getByTestId('keybinding-action-hint'));
        sendKey(win, 'k');
        expect([KeybindingsStorage.get().hint, Boolean(view.getByTestId('keybinding-shared-hint'))]).toEqual([['h', 'k'], true]);

        fireEvent.press(view.getByTestId('keybinding-swap-confirm-cancel'));
        expect(KeybindingsStorage.get().confirm).toEqual(['Escape']);
        fireEvent.press(view.getByTestId('keybinding-reset-defaults'));
        expect([KeybindingsStorage.get().confirm, KeybindingsStorage.get().card_0]).toEqual([['Enter', ' '], ['1', 'q']]);

        sendKey(win, 'Escape');
        expect(onClose).toHaveBeenCalledTimes(1);
      });
    });

    it('stacks KeybindingSheet cleanly over SettingsSheet so Escape closes only KeybindingSheet first', () => {
      withWebKeyEnv(win => {
        const onCloseSettings = jest.fn();
        const view = render(wrap(<SettingsSheet visible onClose={onCloseSettings} />));
        fireEvent.press(view.getByTestId('options-keyboard-controls'));
        expect(view.getByTestId('keybinding-sheet')).toBeTruthy();
        sendKey(win, 'Escape');
        expect(onCloseSettings).not.toHaveBeenCalled();
        sendKey(win, 'Escape');
        expect(onCloseSettings).toHaveBeenCalledTimes(1);
      });
    });
  });

  describe('[UI-23] + [UI-21] AdventureMode, UnlockReveal, FriendRescueModal, DefeatOverlay & StoryEndingModal', () => {
    it('wires Enter/Escape mash-to-play & global SettingsSheet inside AdventureMode without breaking ActiveOverlay mutex', () => {
      withWebKeyEnv(win => {
        const advSave = { ...createNewSave(), stars: { '1-1': 3 }, plays: { '1-1': 1 }, seenMechanics: ['set_rule', 'hearts'] };
        const view = render(wrap(<AdventureMode initialSave={advSave} coldOpen={false} onExit={jest.fn()} />));

        fireEvent.press(view.getByTestId('adventure-settings-trigger'));
        expect(view.getByTestId('settings-sheet')).toBeTruthy();
        sendKey(win, 'Escape');
        expect(view.queryByTestId('settings-sheet')).toBeNull();

        sendKey(win, 'Enter'); expect(view.getByTestId('preview-play')).toBeTruthy();
        sendKey(win, 'Escape');
        sendKey(win, 'Enter'); expect(view.getByTestId('preview-play')).toBeTruthy();
        sendKey(win, 'Enter'); expect(view.getByTestId('run-stage')).toBeTruthy();
      });
    });

    it('supports Enter/Escape keyboard flow on UnlockReveal, FriendRescueModal, DefeatOverlay & StoryEndingModal', () => {
      withWebKeyEnv(win => {
        jest.useFakeTimers();

        const onEquip = jest.fn();
        const unlockView = render(wrap(
          <UnlockReveal unlocks={[{ kind: 'weapon', id: 'blast-powder', star: 1, firstWeapon: false }]} save={createNewSave()} onUseFighter={noop} onEquipCharm={onEquip} onDone={jest.fn()} />
        ));
        sendKey(win, 'Enter', 600); sendKey(win, 'Enter', 600);
        expect(onEquip).toHaveBeenCalledWith('blast-powder');
        unlockView.unmount();

        const [onRescue, onUseFighter, onCloseRescue] = [jest.fn(), jest.fn(), jest.fn()];
        const rescueView = render(wrap(<FriendRescueModal keyDef={getMapKey('key-1')!} save={createNewSave()} onRescue={onRescue} onUseFighter={onUseFighter} onClose={onCloseRescue} />));
        sendKey(win, 'ArrowDown'); sendKey(win, 'Enter');
        expect(onRescue).toHaveBeenCalledTimes(1);
        sendKey(win, 'Enter');
        expect(onUseFighter).toHaveBeenCalledWith(onRescue.mock.calls[0][1]);
        expect(onCloseRescue).toHaveBeenCalledWith(false);
        rescueView.unmount();

        const [lvl, save] = [getLevel('1-2'), createNewSave()];
        const postMapSave = { ...save, stars: { ...save.stars, '1-1': 1, '1-2': 1, '1-3': 1 } };
        const lostRun = { ...createRun(lvl, postMapSave, { seed: 7 }), status: 'lost' as const, endReason: 'hearts' as const, hearts: 0 };
        KeybindingsStorage.bindAction('retry', 'x');
        for (const [targetSave, expectedMap] of [[postMapSave, 1], [save, 0]] as const) {
          const [onRetry, onMap] = [jest.fn(), jest.fn()];
          const v = render(wrap(<DefeatOverlay level={lvl} run={lostRun} result={applyLevelResult(targetSave, lvl, 0, 0, lostRun)} onRetry={onRetry} onFullBreakdown={noop} onCamp={noop} onMap={onMap} />));
          act(() => { win.dispatchKey('x'); win.dispatchKey('Escape'); });
          expect([onRetry.mock.calls.length, onMap.mock.calls.length]).toEqual([1, expectedMap]);
          v.unmount();
        }
        KeybindingsStorage.reset();

        const onEndingDone = jest.fn();
        const endingView = render(wrap(<StoryEndingModal visible save={save} onDone={onEndingDone} />));
        sendKey(win, 'Escape'); expect(endingView.getByTestId('ending-paused-pill')).toBeTruthy();
        sendKey(win, 'Enter'); expect(endingView.queryByTestId('ending-paused-pill')).toBeNull();
        sendKey(win, 'Enter'); sendKey(win, 'Enter'); sendKey(win, ' ');
        expect(onEndingDone).toHaveBeenCalledTimes(1);
        endingView.unmount();
      });
    });
  });
});
