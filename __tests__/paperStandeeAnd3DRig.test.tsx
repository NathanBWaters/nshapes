import React from 'react';
import { Platform, View } from 'react-native';
import { render } from '@testing-library/react-native';
import {
  PAPER_STICKER_BORDER_COLOR,
  PAPER_STICKER_SHADOW_COLOR,
  PaperSticker,
  buildPaperStickerWebFilter,
} from '@/components/papercraft/PaperSticker';
import { PaperStandee } from '@/components/papercraft/PaperStandee';
import { FighterAvatar } from '@/components/fighters/FighterAvatar';
import { EnemyAvatar } from '@/components/enemies/EnemyAvatar';
import { WeaponAvatar } from '@/components/weapons/WeaponAvatar';
import { CosmeticThumb } from '@/components/wardrobe/CosmeticThumb';
import { COSMETICS_BY_ID } from '@/rig/cosmetics';
import { WEAPONS } from '@/utils/gameDefinitions';

describe('Papercraft Die-Cut Stickers & Standees', () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('builds a balanced 8-direction alpha-contour CSS filter string + warm elevation shadow', () => {
    const filter = buildPaperStickerWebFilter(2.5);
    const matches = filter.match(/drop-shadow\(/g) ?? [];
    // 8 balanced octagon contour passes + 1 soft warm tabletop elevation shadow
    expect(matches).toHaveLength(9);
    expect(filter).toContain(PAPER_STICKER_BORDER_COLOR);
    expect(filter).toContain(PAPER_STICKER_SHADOW_COLOR);

    const noShadow = buildPaperStickerWebFilter(2, '#FBF8F1', PAPER_STICKER_SHADOW_COLOR, false);
    expect((noShadow.match(/drop-shadow\(/g) ?? []).length).toBe(8);
  });

  it('renders PaperSticker & PaperStandee with clean silhouetteMode bypass and zero layout distortion', () => {
    const withBase = render(
      <PaperStandee size={72} showStandeeBase testID="standee-live">
        <View testID="standee-child" style={{ width: 72, height: 72 }} />
      </PaperStandee>
    );
    expect(withBase.getByTestId('standee-live')).toBeTruthy();
    expect(withBase.getByTestId('standee-child')).toBeTruthy();
    expect(withBase.getByTestId('paper-standee-base')).toBeTruthy();
    withBase.unmount();

    const silStandee = render(
      <PaperStandee size={72} showStandeeBase silhouetteMode testID="standee-sil">
        <View testID="standee-child-sil" style={{ width: 72, height: 72 }} />
      </PaperStandee>
    );
    expect(silStandee.getByTestId('standee-sil')).toBeTruthy();
    expect(silStandee.queryByTestId('paper-standee-base')).toBeNull();
    silStandee.unmount();

    const sticker = render(
      <PaperSticker borderPx={2} testID="sticker-item">
        <View testID="sticker-child" style={{ width: 32, height: 32 }} />
      </PaperSticker>
    );
    expect(sticker.getByTestId('sticker-item').props.pointerEvents).toBe('box-none');
    sticker.unmount();
  });

  it('wires PaperStandee / PaperSticker across FighterAvatar, EnemyAvatar, WeaponAvatar & CosmeticThumb (and disables in silhouette mode)', () => {
    const fighterStage = render(
      <FighterAvatar character="Orange Tabby" size={72} animate={false} testID="fighter-stage" />
    );
    expect(fighterStage.getByTestId('fighter-stage')).toBeTruthy();
    expect(fighterStage.getByTestId('paper-standee-base')).toBeTruthy();
    fighterStage.unmount();

    const fighterSil = render(
      <FighterAvatar character="Orange Tabby" size={72} silhouette animate={false} testID="fighter-sil" />
    );
    expect(fighterSil.queryByTestId('paper-standee-base')).toBeNull();
    fighterSil.unmount();

    const enemyStage = render(
      <EnemyAvatar enemy="Sunny Gecko" size={72} animate={false} testID="enemy-stage" />
    );
    expect(enemyStage.getByTestId('enemy-stage')).toBeTruthy();
    expect(enemyStage.getByTestId('paper-standee-base')).toBeTruthy();
    enemyStage.unmount();

    const enemyFramed = render(
      <EnemyAvatar enemy="Sunny Gecko" size={48} framed animate={false} testID="enemy-framed" />
    );
    expect(enemyFramed.queryByTestId('paper-standee-base')).toBeNull();
    enemyFramed.unmount();

    const weapon = render(<WeaponAvatar weapon={WEAPONS[0]} size={40} testID="weapon-cutout" />);
    expect(weapon.getByTestId('weapon-cutout')).toBeTruthy();
    weapon.unmount();

    const cosmetic = Object.values(COSMETICS_BY_ID)[0];
    const thumb = render(<CosmeticThumb item={cosmetic} size={52} testID="cosmetic-cutout" />);
    expect(thumb.getByTestId('cosmetic-cutout')).toBeTruthy();
    thumb.unmount();

    expect(typeof Platform.OS).toBe('string');
  });
});
