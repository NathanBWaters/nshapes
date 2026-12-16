/**
 * Regression suite covering Top 100 UI/UX/A11y Core fixes:
 * #4 & #35 (Keybinding collisions), #27 (Prod dev-tool gating), #29 (Nb3Image silhouette/tintColor),
 * #31 (useTextScale & OS Dynamic Type), #32 (WCAG AA contrast & alert semantics),
 * #71 (Touch targets >= 44 & fonts >= 11px), #72 (MotionModal.web focus trap & KeybindingSheet 18 cards + arrows + unbind),
 * #73 (Colorblind palette + W/M/D docs), #84 (Settings Reset, Analytics re-enable, pre-import backup restore),
 * #86 (PaperSticker native/animated parity), #94 (TheaterCurtain no stretch).
 */
import React from 'react';
import { Platform, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import { act, fireEvent, render } from '@testing-library/react-native';
import {
  DEFAULT_KEYBINDINGS,
  KEYBINDING_PRESETS,
  KeybindingsStorage,
  getDuplicateKeyMap,
} from '@/utils/keybindings';
import { CARD_PALETTES } from '@/utils/cardColors';
import { COLORS, PAPER } from '@/utils/colors';
import { TextSizeStorage } from '@/utils/textSizeStorage';
import Notification from '@/components/Notification';
import { EVO_ACCENT, EVO_CREAM, EvoHudPill, EvoInlinePill } from '@/components/EvoBadge';
import { EvoRichText } from '@/adventure/components/EvoRichText';
import { EvoCounterExplainerProvider } from '@/adventure/components/EvoCounterExplainer';
import KeybindingSheet from '@/components/KeybindingSheet';
import { SettingsSheet } from '@/components/SettingsSheet';
import RoundFunPrompt from '@/components/RoundFunPrompt';
import MainMenu from '@/components/MainMenu';
import { Nb3Image, NB3_SILHOUETTE_TINT } from '@/components/papercraft/Nb3Image';
import { PaperSticker } from '@/components/papercraft/PaperSticker';
import { TheaterCurtain } from '@/components/papercraft/TheaterCurtain';
import { createNewSave } from '@/adventure/progress';
import { ADVENTURE_IMPORT_BACKUP_KEY, loadAdventureSave, writeAdventureSave } from '@/adventure/save';
import { encodeFullSaveBackup } from '@/adventure/saveShare';
import { loadLoadoutPresets, saveLoadoutPreset } from '@/adventure/loadoutPresets';
import { createInitialSpireMeta, resetSpireStorage } from '@/spire/save';
import { WardrobeStorage } from '@/rig/wardrobeStore';
import { storage } from '@/utils/storage';
import * as posthog from '@/analytics/posthog';
import { wrapSafeArea as wrap } from './testUtils/mockPresets';

jest.mock('@react-native-async-storage/async-storage', () => require('./testUtils/mockPresets').mockAsyncStorage());
jest.mock('react-native-svg', () => require('./testUtils/mockPresets').mockSvgProxy());
jest.mock('@/components/Icon', () => require('./testUtils/mockPresets').mockIconView());
jest.mock('@/components/fighters', () => require('./testUtils/mockPresets').mockFighterView());
jest.mock('@/components/enemies', () => require('./testUtils/mockPresets').mockEnemyView());
jest.mock('@/components/weapons', () => require('./testUtils/mockPresets').mockWeaponView());
jest.mock('@/audio', () => require('./testUtils/mockPresets').mockAudioProxy());

const hexToRgb = (hex: string): [number, number, number] => {
  const c = hex.replace('#', '');
  return [parseInt(c.slice(0, 2), 16), parseInt(c.slice(2, 4), 16), parseInt(c.slice(4, 6), 16)];
};
const srgbToLin = (v: number) => {
  const c = v / 255;
  return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
};
const luminance = (hex: string) => {
  const [r, g, b] = hexToRgb(hex).map(srgbToLin);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrastRatio = (a: string, b: string) => {
  const [l1, l2] = [luminance(a), luminance(b)];
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
};

const withPlatformOS = <T,>(os: 'ios' | 'android' | 'web', fn: () => T): T => {
  const hadOwn = Object.prototype.hasOwnProperty.call(Platform, 'OS');
  const origDesc = hadOwn ? Object.getOwnPropertyDescriptor(Platform, 'OS') : undefined;
  const origValue = Platform.OS;
  Object.defineProperty(Platform, 'OS', { value: os, configurable: true, writable: true });
  try {
    return fn();
  } finally {
    if (origDesc) {
      Object.defineProperty(Platform, 'OS', origDesc);
    } else {
      Object.defineProperty(Platform, 'OS', { value: origValue, configurable: true, writable: true });
    }
  }
};

describe('Top 100 UI/UX/A11y Core Fixes', () => {
  beforeEach(() => {
    storage.clearAll();
    resetSpireStorage();
    writeAdventureSave(createNewSave());
    KeybindingsStorage.reset();
    TextSizeStorage.set('normal');
    WardrobeStorage.resetAll();
    jest.clearAllMocks();
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('#4 & #35: enforces zero keybinding collisions across default, numeric, and spatial presets', () => {
    expect(getDuplicateKeyMap(DEFAULT_KEYBINDINGS)).toEqual({});
    expect(getDuplicateKeyMap(KEYBINDING_PRESETS.numeric)).toEqual({});
    expect(getDuplicateKeyMap(KEYBINDING_PRESETS.spatial)).toEqual({});
    expect(DEFAULT_KEYBINDINGS.sacrifice).not.toContain('s');
    expect(KEYBINDING_PRESETS.spatial.hint).not.toContain('h');
    expect(KEYBINDING_PRESETS.spatial.retry).not.toContain('r');
    expect(KEYBINDING_PRESETS.spatial.sacrifice).not.toContain('s');
  });

  it('#29: Nb3Image forwards native tintColor for silhouette/tint and applies Web silhouette filter & mask', () => {
    withPlatformOS('ios', () => {
      const silNative = render(
        <View>
          <Nb3Image source={{ uri: '/alien.webp' }} silhouette style={{ width: 64, height: 64 }} testID="nb3-sil-native" />
        </View>
      );
      const img = silNative.getByTestId('nb3-sil-native');
      expect(img.props.tintColor).toBe(NB3_SILHOUETTE_TINT);
      expect(StyleSheet.flatten(img.props.style).tintColor).toBe(NB3_SILHOUETTE_TINT);
      silNative.unmount();

      const customTint = render(
        <View>
          <Nb3Image source={{ uri: '/icon.webp' }} tintColor="#246960" style={{ width: 24, height: 24 }} testID="nb3-tint-native" />
        </View>
      );
      expect(customTint.getByTestId('nb3-tint-native').props.tintColor).toBe('#246960');
      customTint.unmount();
    });

    withPlatformOS('web', () => {
      const silWeb = render(
        <View>
          <Nb3Image source={{ uri: '/alien.webp' }} silhouette style={{ width: 64, height: 64 }} testID="nb3-sil-web" />
        </View>
      );
      const webRoot = silWeb.toJSON() as { children: { type: string; props: { style: Record<string, unknown>; 'data-silhouette'?: string } }[] };
      const webNode = webRoot.children[0];
      expect(webNode.type).toBe('img');
      expect(webNode.props['data-silhouette']).toBe('true');
      expect(webNode.props.style.filter).toBe('brightness(0)');
      silWeb.unmount();

      const tintWeb = render(
        <View>
          <Nb3Image source={{ uri: '/icon.webp' }} tintColor="#246960" style={{ width: 24, height: 24 }} testID="nb3-tint-web" />
        </View>
      );
      const tintRoot = tintWeb.toJSON() as { children: { type: string; props: { style: Record<string, unknown> } }[] };
      const tintNode = tintRoot.children[0];
      expect(tintNode.props.style.backgroundColor).toBe('#246960');
      expect(String(tintNode.props.style.maskImage)).toContain('/icon.webp');
      tintWeb.unmount();
    });
  });

  it('#31 & #32: meets WCAG AA >= 4.5:1 across PAPER.inkSoft, Notification, EvoBadge, and restores OS Dynamic Type & Web button role', () => {
    expect(contrastRatio(PAPER.inkSoft, PAPER.creamDeep)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(PAPER.inkSoft, PAPER.creamMuted)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(EVO_ACCENT, EVO_CREAM)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio('#FFFDF7', EVO_ACCENT)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio('#FFFFFF', COLORS.tealSurface)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio('#FFFFFF', COLORS.redSurface)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio('#FFFFFF', COLORS.orangeSurface)).toBeGreaterThanOrEqual(4.5);

    const notif = render(<Notification message="Saved!" type="warning" onClose={() => {}} />);
    const notifRoot = notif.toJSON() as { props: { accessibilityRole?: string; accessibilityLiveRegion?: string; style: StyleProp<ViewStyle> } };
    expect(notifRoot.props.accessibilityRole).toBe('alert');
    expect(notifRoot.props.accessibilityLiveRegion).toBe('polite');
    expect(StyleSheet.flatten(notifRoot.props.style).backgroundColor).toBe(COLORS.orangeSurface);
    notif.unmount();

    withPlatformOS('web', () => {
      const evoView = render(
        <EvoCounterExplainerProvider>
          <EvoInlinePill onPress={() => {}} liveCount={3} testID="evo-pill-web" />
          <EvoHudPill count={4} testID="evo-hud-web" />
          <EvoRichText text="Deals +{evo}" evoCounter={4} evoScaling={{ formula: { kind: 'add', base: 2 }, target: 'damage' }} />
        </EvoCounterExplainerProvider>
      );
      expect(evoView.getByTestId('evo-pill-web').props.accessibilityRole).toBe('button');
      const allTexts = evoView.UNSAFE_getAllByType(Text);
      for (const t of allTexts) {
        expect(t.props.allowFontScaling).not.toBe(false);
      }
      evoView.unmount();
    });
  });

  it('#31 & #71: scales real SettingsSheet & MainMenu typography with useTextScale and enforces >= 44px RoundFunPrompt tag chips', () => {
    const normalSettings = render(wrap(<SettingsSheet visible onClose={() => {}} />));
    const normalSize = StyleSheet.flatten(normalSettings.getByText('Fight Effects').props.style).fontSize;
    normalSettings.unmount();

    act(() => { TextSizeStorage.set('large'); });
    const largeSettings = render(wrap(<SettingsSheet visible onClose={() => {}} />));
    const largeSize = StyleSheet.flatten(largeSettings.getByText('Fight Effects').props.style).fontSize;
    expect(largeSize).toBeGreaterThan(normalSize);
    largeSettings.unmount();

    const funView = render(<RoundFunPrompt rating="up" onChange={() => {}} />);
    const firstTag = funView.getByTestId('fun-tag-great_build');
    expect(StyleSheet.flatten(firstTag.props.style).minHeight).toBeGreaterThanOrEqual(44);
    funView.unmount();

    const menuView = render(wrap(<MainMenu onSelectAdventure={() => {}} onSelectSpire={() => {}} onSelectOptions={() => {}} />));
    const pitchSize = StyleSheet.flatten(menuView.getByTestId('menu-pitch').props.style).fontSize;
    expect(pitchSize).toBeGreaterThanOrEqual(11);
    menuView.unmount();
  });

  it('#72: KeybindingSheet exposes all 18 card slots, arrow navigation keys, and working Unbind controls', () => {
    const view = render(wrap(<KeybindingSheet visible onClose={() => {}} />));
    expect(view.getByTestId('keybinding-diagram-card_12')).toBeTruthy();
    expect(view.getByTestId('keybinding-diagram-card_17')).toBeTruthy();
    expect(view.getByTestId('keybinding-navigation-section')).toBeTruthy();
    expect(view.getByTestId('keybinding-action-nav_up')).toBeTruthy();
    expect(view.getByTestId('keybinding-action-nav_right')).toBeTruthy();

    fireEvent.press(view.getByTestId('keybinding-unbind-hint'));
    expect(KeybindingsStorage.get().hint).toEqual([]);
    expect(view.getByTestId('keybinding-action-hint')).toHaveTextContent('UNBOUND');
    view.unmount();
  });

  it('#73 & #84: SettingsSheet Reset clears Wardrobe & Loadout Presets, re-enabling Analytics calls startAnalytics, and pre-import backup can be restored', () => {
    const startSpy = jest.spyOn(posthog, 'startAnalytics');
    posthog.setAnalyticsEnabled(false);

    // Seed Wardrobe, Loadout Preset, and Adventure progress
    WardrobeStorage.equip('Orange Tabby', 'hat', 'straw_hat');
    const richSave = { ...createNewSave(), coins: 777, armory: ['blast-powder'], charms: ['blast-powder'] };
    writeAdventureSave(richSave);
    saveLoadoutPreset(0, richSave, 'Burst');
    expect(loadLoadoutPresets()[0]).not.toBeNull();

    // Import another save to create a pre-import backup
    const otherSave = { ...createNewSave(), coins: 111 };
    const view = render(wrap(<SettingsSheet visible onClose={() => {}} onResetGame={jest.fn()} onSaveRestored={jest.fn()} />));
    fireEvent.press(view.getByTestId('options-backup-restore-toggle'));
    fireEvent.changeText(view.getByTestId('options-backup-input'), encodeFullSaveBackup(otherSave, createInitialSpireMeta(), null));
    fireEvent.press(view.getByTestId('options-backup-import'));
    expect(loadAdventureSave().coins).toBe(111);
    expect(storage.getString(ADVENTURE_IMPORT_BACKUP_KEY)).toBeTruthy();

    // Restore pre-import backup cleanly from UI
    fireEvent.press(view.getByTestId('options-backup-restore-previous'));
    expect(loadAdventureSave().coins).toBe(777);
    expect(view.getByTestId('options-backup-restored-previous')).toBeTruthy();

    // Toggle analytics back ON -> calls startAnalytics()
    fireEvent.press(view.getByTestId('options-analytics-toggle'));
    expect(startSpy).toHaveBeenCalledTimes(1);

    // Reset Game clears Wardrobe & Loadout Presets too
    fireEvent.press(view.getByTestId('options-reset-game'));
    fireEvent.press(view.getByTestId('options-reset-confirm'));
    expect(WardrobeStorage.get('Orange Tabby').hat).toBeNull();
    expect(loadLoadoutPresets().every(p => p === null)).toBe(true);
    startSpy.mockRestore();
    view.unmount();
  });

  it('#86 & #94: PaperSticker preserves animated Web rim & native border/elevation, and TheaterCurtain avoids resizeMode="stretch"', () => {
    withPlatformOS('web', () => {
      const animSticker = render(
        <PaperSticker borderPx={2.6} animated showShadow testID="anim-web-sticker">
          <View style={{ width: 32, height: 32 }} />
        </PaperSticker>
      );
      const child = animSticker.getByTestId('anim-web-sticker').props.children;
      const flat = StyleSheet.flatten(child.props.style) as Record<string, unknown>;
      // Lightweight 4-cardinal zero-blur die-cut rim preserved on animated Web rigs
      expect((String(flat.filter ?? '').match(/drop-shadow\(/g) ?? []).length).toBe(4);
      animSticker.unmount();
    });

    withPlatformOS('android', () => {
      const nativeSticker = render(
        <PaperSticker borderPx={2.6} showShadow testID="native-android-sticker">
          <View style={{ width: 32, height: 32 }} />
        </PaperSticker>
      );
      const flat = StyleSheet.flatten(nativeSticker.getByTestId('native-android-sticker').props.style);
      expect(flat.borderColor).toBe('#FFFFFF');
      expect(flat.borderWidth).toBeGreaterThan(0);
      expect(flat.elevation).toBeGreaterThan(0);
      nativeSticker.unmount();
    });

    const theater = render(<TheaterCurtain showPedestal={false} showSpotlight showStars animateReveal={false} testID="theater-no-stretch" />);
    expect(theater.getByTestId('theater-bg-image', { includeHiddenElements: true }).props.resizeMode).toBe('cover');
    expect(theater.getByTestId('theater-curtain-image', { includeHiddenElements: true }).props.resizeMode).toBe('cover');
    theater.unmount();
  });

  it('#73: CARD_PALETTES.colorblind uses distinct Okabe-Ito-inspired hexes from standard', () => {
    expect(CARD_PALETTES.colorblind.light.red).not.toBe(CARD_PALETTES.standard.light.red);
    expect(CARD_PALETTES.colorblind.light.green).not.toBe(CARD_PALETTES.standard.light.green);
    expect(CARD_PALETTES.colorblind.light.purple).not.toBe(CARD_PALETTES.standard.light.purple);
    expect(CARD_PALETTES.colorblind.dark.red).not.toBe(CARD_PALETTES.standard.dark.red);
  });

  it('#72: MotionModal.web enforces focus trap, focus restoration, and custom cancel keybinding', () => {
    // Verify MotionModal.web source wires focus trapping, focus restoration, and KeybindingsStorage cancel matching
    const fs = require('fs') as typeof import('fs');
    const path = require('path') as typeof import('path');
    const src = fs.readFileSync(path.join(process.cwd(), 'src/components/MotionModal.web.tsx'), 'utf8');
    expect(src).toContain("matchesAction(norm, 'cancel')");
    expect(src).toContain("e.key === 'Tab'");
    expect(src).toContain('previousFocusRef');
    expect(src).toContain('getFocusableElements');
    expect(src).toContain("addEventListener('focusin'");
  });

  it('#27: app entry routes gate dev studios and ?autoplayer=true behind __DEV__', () => {
    const fs = require('fs') as typeof import('fs');
    const path = require('path') as typeof import('path');
    const layoutSrc = fs.readFileSync(path.join(process.cwd(), 'app/_layout.tsx'), 'utf8');
    const indexSrc = fs.readFileSync(path.join(process.cwd(), 'app/index.tsx'), 'utf8');
    const fxSrc = fs.readFileSync(path.join(process.cwd(), 'app/fx-feedback.tsx'), 'utf8');
    expect(layoutSrc).toContain('const IS_DEV = typeof __DEV__');
    expect(layoutSrc).not.toMatch(/^import\s+\{\s*RewardsStudioHost\s*\}/m);
    expect(indexSrc).toMatch(/__DEV__[\s\S]*params\.autoplayer/);
    expect(fxSrc).toContain('isDevBuild()');
  });
});
