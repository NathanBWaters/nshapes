import React from 'react';
import { fireEvent,render } from '@testing-library/react-native';
import { EnemyAvatar } from '@/components/enemies';
import { hasAlienEnemyAssets,toAlienSlug } from '@/components/enemies/alienEnemyRegistry';
import { ALL_CUSTOM_ENEMY_RIG_NAMES } from '@/components/enemies/enemyRegistry';
import { getEnemyHealthState } from '@/utils/enemyAnimations';

describe('Custom Enemy Rigs & Procedural Animation Engine', () => {
  const alienArtFor = (name: string) => hasAlienEnemyAssets(toAlienSlug(name));

  it('renders every custom enemy rig cleanly without errors', () => {
    for (const enemyName of ALL_CUSTOM_ENEMY_RIG_NAMES) {
      const { getByTestId, unmount } = render(
        <EnemyAvatar
          testID={`enemy-${enemyName}`}
          enemy={enemyName}
          size={64}
          hp={2}
          maxHp={4}
          mood="menacing"
          framed
        />
      );
      expect(getByTestId(`enemy-${enemyName}`)).toBeTruthy();
      unmount();
    }
  });

  it('maps progressive HP wear states and renders battle-damage overlays', () => {
    expect(getEnemyHealthState(10, 10)).toBe('pristine');
    expect(getEnemyHealthState(7, 10)).toBe('scuffed');
    expect(getEnemyHealthState(4, 10)).toBe('battered');
    expect(getEnemyHealthState(2, 10)).toBe('critical');
    expect(getEnemyHealthState(0, 10)).toBe('knocked_out');

    const { getByTestId, getByLabelText, rerender } = render(
      <EnemyAvatar testID="wear-foe" enemy="The Hydra" hp={4} maxHp={10} />
    );
    expect(getByTestId('enemy-damage-overlay')).toBeTruthy();
    expect(getByLabelText('The Hydra enemy (battered)')).toBeTruthy();

    rerender(<EnemyAvatar testID="wear-foe" enemy="The Hydra" hp={0} maxHp={10} />);
    expect(getByLabelText('The Hydra enemy (knocked_out)')).toBeTruthy();
  });

  it('triggers poke on 1x tap and rage_spin easter egg on 5x rapid taps', () => {
    const onPoke = jest.fn();
    const { getByTestId } = render(
      <EnemyAvatar
        testID="interactive-enemy"
        enemy="Goblin Saboteur"
        interactive
        onPoke={onPoke}
      />
    );

    const target = getByTestId('interactive-enemy');
    fireEvent.press(target);
    expect(onPoke).toHaveBeenLastCalledWith('poke');

    fireEvent.press(target);
    fireEvent.press(target);
    fireEvent.press(target);
    fireEvent.press(target);
    expect(onPoke).toHaveBeenLastCalledWith('rage_spin');
  });
});
