import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { PixelRatio, Platform } from 'react-native';
import { act, fireEvent, render } from '@testing-library/react-native';
import { ALL_ARMORY_WEAPON_IDS, armoryBaseWeapon } from '@/adventure/data/armory';
import UnlockReveal from '@/adventure/components/UnlockReveal';
import { createNewSave } from '@/adventure/progress';
import { WeaponAvatar } from '@/components/weapons';
import {
  NB3_WEAPON_ICONS,
  NB3_WEAPON_ICONS_HD,
  WEAPON_ART_HD_MAX_PX,
  WEAPON_ART_HD_MIN_PX,
  WEAPON_ART_SM_MAX_PX,
  WeaponArtIcon,
  preloadWeaponArt,
  resolveWeaponArtSource,
  selectWeaponArtTier,
} from '@/components/papercraft/nb3IconAssets';
import * as nb3Preload from '@/components/papercraft/nb3Preload';
import * as paperTextures from '@/utils/paperTextures';

jest.mock('@/components/Icon', () => require('./testUtils/mockPresets').mockIconView());

jest.mock('@/components/fighters', () => {
  const ReactActual = require('react');
  const { Text: RNText } = require('react-native');
  return {
    FighterAvatar: ({ testID, character }: { testID?: string; character: string }) =>
      ReactActual.createElement(RNText, { testID }, character),
  };
});

jest.mock('@/components/enemies', () => require('./testUtils/mockPresets').mockEnemyView('text'));

jest.mock('@/audio', () => {
  const band = new Proxy(
    { inFight: false, gridMs: 62.5 } as Record<string, unknown>,
    {
      get(target, key: string) {
        if (key in target) return target[key];
        return () => undefined;
      },
    }
  );
  return {
    sfx: jest.fn(),
    music: { play: jest.fn(), stop: jest.fn() },
    band,
  };
});

jest.mock('react-native-svg', () => require('./testUtils/mockPresets').mockSvgProxy());

const ROOT = path.resolve(__dirname, '..');

function readWebpDims(filePath: string): { w: number; h: number } {
  const buf = fs.readFileSync(filePath);
  const chunk = buf.subarray(12, 16).toString('ascii');
  if (chunk === 'VP8X') {
    return { w: 1 + buf.readUIntLE(24, 3), h: 1 + buf.readUIntLE(27, 3) };
  }
  if (chunk === 'VP8 ') {
    return { w: buf.readUInt16LE(26) & 0x3fff, h: buf.readUInt16LE(28) & 0x3fff };
  }
  if (chunk === 'VP8L') {
    const bits = buf.readUInt32LE(21);
    return { w: (bits & 0x3fff) + 1, h: ((bits >> 14) & 0x3fff) + 1 };
  }
  throw new Error(`Not a WebP file: ${filePath}`);
}

describe('Dual-Tier Weapon Art Resolution & Automatic Tier Selection', () => {
  const origOS = Platform.OS;

  afterEach(() => {
    Object.defineProperty(Platform, 'OS', { value: origOS, configurable: true });
    jest.restoreAllMocks();
  });

  it('ships matching sm (160px) and hd (400–480px) WebP assets for all 60 Armory weapons', () => {
    expect(Object.keys(NB3_WEAPON_ICONS).sort()).toEqual([...ALL_ARMORY_WEAPON_IDS].sort());
    expect(Object.keys(NB3_WEAPON_ICONS_HD).sort()).toEqual([...ALL_ARMORY_WEAPON_IDS].sort());

    for (const id of ALL_ARMORY_WEAPON_IDS) {
      const smPath = path.join(ROOT, 'assets', 'papercraft', 'weapons', `${id}.webp`);
      const hdPath = path.join(ROOT, 'assets', 'papercraft', 'weapons-hd', `${id}.webp`);
      expect(fs.existsSync(smPath)).toBe(true);
      expect(fs.existsSync(hdPath)).toBe(true);

      const sm = readWebpDims(smPath);
      const hd = readWebpDims(hdPath);
      const smMajor = Math.max(sm.w, sm.h);
      const hdMajor = Math.max(hd.w, hd.h);

      expect(smMajor).toBe(WEAPON_ART_SM_MAX_PX);
      expect(hdMajor).toBeGreaterThanOrEqual(WEAPON_ART_HD_MIN_PX);
      expect(hdMajor).toBeLessThanOrEqual(WEAPON_ART_HD_MAX_PX);
      expect(Math.abs(sm.w / sm.h - hd.w / hd.h)).toBeLessThanOrEqual(0.03);
    }
  });

  it('keeps small/medium UI surfaces on sm and automatically promotes large hero surfaces to hd', () => {
    // Small & medium UI icons (chips 16pt, belt 24pt, shop 36pt, armory 38pt, fighter picker 44pt, explainer 50pt)
    for (const dpr of [1, 2, 3]) {
      for (const size of [16, 20, 24, 30, 34, 36, 38, 44, 50]) {
        expect(selectWeaponArtTier(size, dpr)).toBe('sm');
      }
    }

    // UnlockReveal weapon & evolution heroes (84..164pt)
    // On 2x Retina desktop/iPad & 3x iPhone: ALL UnlockReveal hero sizes use hd
    for (const dpr of [2, 3]) {
      for (const size of [84, 98, 110, 132, 138, 164]) {
        expect(selectWeaponArtTier(size, dpr)).toBe('hd');
      }
    }
    // On 1x display: 164pt > 160px promotes to hd, while 98pt & 132pt stay crisp on 160px sm
    expect(selectWeaponArtTier(164, 1)).toBe('hd');
    expect(selectWeaponArtTier(132, 1)).toBe('sm');
    expect(selectWeaponArtTier(98, 1)).toBe('sm');

    // Explicit overrides work when requested
    expect(selectWeaponArtTier(24, 1, 'hd')).toBe('hd');
    expect(selectWeaponArtTier(164, 3, 'sm')).toBe('sm');
  });

  it('resolves distinct sm vs hd sources and accounts for style dimensions & scale hints', () => {
    const smRes = resolveWeaponArtSource('blast-powder', 36, { dpr: 3 });
    const hdRes = resolveWeaponArtSource('blast-powder', 164, { dpr: 3 });
    expect(smRes.tier).toBe('sm');
    expect(smRes.source).toBe(NB3_WEAPON_ICONS['blast-powder']);
    expect(hdRes.tier).toBe('hd');
    expect(hdRes.source).toBe(NB3_WEAPON_ICONS_HD['blast-powder']);

    // Scale hint promotes zoomed containers
    const scaled = resolveWeaponArtSource('glass-sword', 60, { dpr: 2, scale: 1.5 });
    expect(scaled.tier).toBe('hd');
    expect(scaled.source).toBe(NB3_WEAPON_ICONS_HD['glass-sword']);

    // Unknown weapon falls back safely
    expect(resolveWeaponArtSource('does-not-exist', 164, { dpr: 3 })).toEqual({
      source: undefined,
      tier: 'sm',
    });
  });

  it('renders WeaponArtIcon with sm source at small sizes and hd source at hero unlock sizes', () => {
    Object.defineProperty(Platform, 'OS', { value: 'ios', configurable: true });
    jest.spyOn(PixelRatio, 'get').mockReturnValue(3);

    const smTree = render(
      <WeaponArtIcon weaponId="blast-powder" size={36} testID="weapon-sm" />
    );
    const smImg = smTree.getByTestId('weapon-sm');
    expect(smImg.props.source).toBe(NB3_WEAPON_ICONS['blast-powder']);
    smTree.unmount();

    const hdTree = render(
      <WeaponArtIcon weaponId="blast-powder" size={164} testID="weapon-hd" />
    );
    const hdImg = hdTree.getByTestId('weapon-hd');
    expect(hdImg.props.source).toBe(NB3_WEAPON_ICONS_HD['blast-powder']);
    hdTree.unmount();

    // Explicit large width/height in style also promotes to HD even when size prop is small
    const styledHdTree = render(
      <WeaponArtIcon
        weaponId="rainbow-charm"
        size={32}
        style={{ width: 120, height: 120 }}
        testID="weapon-styled-hd"
      />
    );
    expect(styledHdTree.getByTestId('weapon-styled-hd').props.source).toBe(
      NB3_WEAPON_ICONS_HD['rainbow-charm']
    );
    styledHdTree.unmount();
  });

  it('emits data-art-tier and high fetchPriority for HD weapons on Web', () => {
    Object.defineProperty(Platform, 'OS', { value: 'web', configurable: true });
    const origWindow = (globalThis as { window?: unknown }).window;
    (globalThis as { window?: unknown }).window = { devicePixelRatio: 2 };
    jest.spyOn(paperTextures, 'resolvePaperTextureUri').mockImplementation((src) =>
      src === NB3_WEAPON_ICONS_HD['blast-powder']
        ? '/assets/papercraft/weapons-hd/blast-powder.webp'
        : '/assets/papercraft/weapons/blast-powder.webp'
    );
    try {
      const smTree = render(
        <WeaponArtIcon weaponId="blast-powder" size={36} testID="web-sm" />
      );
      const smNode = smTree.toJSON() as { type: string; props: Record<string, unknown> };
      expect(smNode.type).toBe('img');
      expect(smNode.props['data-art-tier']).toBe('sm');
      expect(smNode.props.fetchPriority).toBeUndefined();
      expect(smNode.props.src).toBe('/assets/papercraft/weapons/blast-powder.webp');
      smTree.unmount();

      const hdTree = render(
        <WeaponArtIcon weaponId="blast-powder" size={164} testID="web-hd" />
      );
      const hdNode = hdTree.toJSON() as { type: string; props: Record<string, unknown> };
      expect(hdNode.type).toBe('img');
      expect(hdNode.props['data-art-tier']).toBe('hd');
      expect(hdNode.props.fetchPriority).toBe('high');
      expect(hdNode.props.src).toBe('/assets/papercraft/weapons-hd/blast-powder.webp');
      hdTree.unmount();
    } finally {
      (globalThis as { window?: unknown }).window = origWindow;
    }
  });

  it('preloads the HD hero weapon behind UnlockReveal mystery box and renders HD on reveal', () => {
    jest.useFakeTimers();
    Object.defineProperty(Platform, 'OS', { value: 'ios', configurable: true });
    jest.spyOn(PixelRatio, 'get').mockReturnValue(3);
    const preloadSpy = jest.spyOn(nb3Preload, 'preloadNb3Source').mockImplementation(() => {});

    try {
      const tree = render(
        <UnlockReveal
          unlocks={[{ kind: 'weapon', id: 'blast-powder', star: 1, firstWeapon: false }]}
          save={createNewSave()}
          onUseFighter={() => {}}
          onEquipCharm={() => {}}
          onDone={() => {}}
        />
      );

      // Before tapping reveal, UnlockReveal has already preloaded the HD weapon asset
      expect(preloadSpy).toHaveBeenCalledWith(NB3_WEAPON_ICONS_HD['blast-powder']);

      // Tap reveal and advance timers past swap
      fireEvent.press(tree.getByLabelText('Reveal reward'));
      act(() => {
        jest.advanceTimersByTime(600);
      });

      const revealed = tree.getByTestId('unlock-revealed-weapon');
      expect(revealed.props.source).toBe(NB3_WEAPON_ICONS_HD['blast-powder']);
      tree.unmount();
    } finally {
      jest.useRealTimers();
    }
  });

  it('preloads only the requested resolution tier via preloadWeaponArt and never warms HD at startup', () => {
    const spy = jest.spyOn(nb3Preload, 'preloadNb3Source').mockImplementation(() => {});
    expect(preloadWeaponArt('glass-sword', 164, { dpr: 3 })).toBe('hd');
    expect(spy).toHaveBeenCalledWith(NB3_WEAPON_ICONS_HD['glass-sword']);

    spy.mockClear();
    expect(preloadWeaponArt('glass-sword', 32, { dpr: 3 })).toBe('sm');
    expect(spy).toHaveBeenCalledWith(NB3_WEAPON_ICONS['glass-sword']);

    const preloadSource = fs.readFileSync(
      path.join(ROOT, 'src', 'components', 'papercraft', 'nb3Preload.ts'),
      'utf8'
    );
    expect(preloadSource).not.toMatch(/NB3_WEAPON_ICONS_HD|weapons-hd/);
  });

  it('renders the exact same NB3 weapon sticker source inside WeaponAvatar and WeaponArtIcon', () => {
    Object.defineProperty(Platform, 'OS', { value: 'ios', configurable: true });
    jest.spyOn(PixelRatio, 'get').mockReturnValue(3);

    const catalyst = armoryBaseWeapon('catalyst-prism')!;
    const avatarTree = render(<WeaponAvatar weapon={catalyst} size={36} testID="avatar-catalyst" />);
    const iconTree = render(<WeaponArtIcon weaponId={catalyst.id} fallbackIcon={catalyst.icon} size={36} testID="icon-catalyst" />);

    const avatarImg = avatarTree.UNSAFE_getByType(require('react-native').Image);
    const iconImg = iconTree.getByTestId('icon-catalyst');
    expect(avatarImg.props.source).toBe(NB3_WEAPON_ICONS['catalyst-prism']);
    expect(iconImg.props.source).toBe(NB3_WEAPON_ICONS['catalyst-prism']);
    avatarTree.unmount();
    iconTree.unmount();
  });

  it('sets position: relative on web Nb3Image elements so stickers paint above NineSlicePlate backgrounds', () => {
    Object.defineProperty(Platform, 'OS', { value: 'web', configurable: true });
    jest.spyOn(paperTextures, 'resolvePaperTextureUri').mockReturnValue('/assets/catalyst-prism.webp');

    const tree = render(<WeaponArtIcon weaponId="catalyst-prism" size={46} testID="web-catalyst" />);
    const json = tree.toJSON() as { type?: string; props?: { style?: { position?: string } } } | null;
    expect(json?.type).toBe('img');
    expect(json?.props?.style?.position).toBe('relative');
    tree.unmount();
  });
});
