import React from 'react';
import { View } from 'react-native';
import { render } from '@testing-library/react-native';
import { PaperSticker } from '@/components/papercraft/PaperSticker';
import { PaperStandee } from '@/components/papercraft/PaperStandee';

describe('Papercraft Die-Cut Stickers & Standees', () => {
  afterEach(() => {
    jest.restoreAllMocks();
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
});
