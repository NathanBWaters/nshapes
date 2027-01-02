/**
 * Round 6 UI clarity & v0.1.534 / v0.1.535 parity regressions:
 *  A. Calm Fight Top Pause Page uses Match terminology ("What is a Match?", zero "Set"/"Sets").
 *  B. Calm Fight Top HUD exposes ? Info inside the tapped hero inspect banner.
 *  C. Lv 1..5 upgrade track + glossary scan in LabItemExplain + unified 8s/12s Fast Match wording.
 *  D. LabTreasureChestModal low-heart guard prevents 1-heart soft-lock while keeping ? Info usable.
 *  E. LabBuildDrawer hides Blast/Fire lane multipliers under Pure Optics Rig and resolves labOwnedInfo cleanly.
 */
import React from 'react';
import { fireEvent, render, within } from '@testing-library/react-native';
import { createLabRunForFighter, startLabFloor } from '@/lab/engine';
import { labWordInfo } from '@/lab/LabBullets';
import { LabBuildDrawer } from '@/lab/LabBuildDrawer';
import { LabFightHud } from '@/lab/LabFightHud';
import { labItemInfo, labOwnedInfo } from '@/lab/LabItemCard';
import { explainSlot, useItemExplain, type ExplainedItem } from '@/lab/LabItemExplain';
import { LabPausePage } from '@/lab/LabPausePage';
import { LabTreasureChestModal } from '@/lab/LabTreasureChestModal';
import type { LabPendingTreasureChest, LabRunState } from '@/lab/types';
import { makeStubAnchors } from './testUtils/audioFxTestHarness';
import { collectText, noop } from './testUtils/coopSpireTestHarness';
import { wrapSafeArea as wrap } from './testUtils/mockPresets';

jest.mock('@react-native-async-storage/async-storage', () => require('./testUtils/mockPresets').mockAsyncStorage());
jest.mock('react-native-svg', () => require('./testUtils/mockPresets').mockSvgProxy());
jest.mock('@/components/Icon', () => require('./testUtils/mockPresets').mockIconText());
jest.mock('@/audio', () => require('./testUtils/mockPresets').mockAudioProxy());
jest.mock('@/utils/haptics', () => ({ triggerHaptic: jest.fn(() => Promise.resolve()), triggerHealHaptic: jest.fn(() => Promise.resolve()) }));
jest.mock('@/components/fighters', () => require('./testUtils/mockPresets').mockFighterView());
jest.mock('@/components/enemies', () => require('./testUtils/mockPresets').mockEnemyView());

const ExplainHost: React.FC<{ about: ExplainedItem }> = ({ about }) => {
  const { explain, page } = useItemExplain();
  React.useEffect(() => { explain(about); }, [about, explain]);
  return <>{page}</>;
};

describe('Round 6 UI & Calm Fight Top / Lv 1..5 parity fixes', () => {
  it('A. LabPausePage uses Match terminology on rule button and speed accessibility label', () => {
    const view = render(
      wrap(
        <LabPausePage
          open
          onClose={noop}
          onSettings={noop}
          onLeave={noop}
          floor={3}
          hero="Panda"
          traits={['color', 'shape', 'number']}
          clockRuns={false}
          topInset={0}
          bottomInset={0}
        />
      )
    );
    expect(collectText(view.getByTestId('lab-rule-btn'))).toContain('What is a Match?');
    expect(view.getByTestId('lab-speed-toggle').props.accessibilityLabel).toContain('Matches');
    expect(view.getByTestId('lab-speed-toggle').props.accessibilityLabel).not.toMatch(/\bsets?\b/i);
    view.unmount();
  });

  it('B. LabFightHud Calm Fight Top exposes ? Info inside hero inspect banner and closes banner on tap', () => {
    const started = startLabFloor(createLabRunForFighter('Sly Fox', 6101));
    const onExplainHero = jest.fn();
    const hud = render(
      wrap(
        <LabFightHud
          run={started.run}
          fight={started.fight}
          anchors={makeStubAnchors() as never}
          biomeId="meadow"
          displayHp={started.fight.foeHp}
          hitNonce={0}
          lastHitDmg={null}
          step={null}
          onPause={noop}
          onOpenBuild={noop}
          onHint={noop}
          onExit={noop}
          shieldNotice={false}
          traitNotice={null}
          live
          reduced
          topInset={0}
          roomW={390}
          roomH={844}
          wide={false}
          onExplainHero={onExplainHero}
        />
      )
    );
    fireEvent.press(hud.getByTestId('lab-fighter-stage-btn'));
    expect(hud.getByTestId('lab-inspect-banner')).toBeTruthy();
    fireEvent.press(hud.getByTestId('lab-inspect-hero-why'));
    expect(onExplainHero).toHaveBeenCalledTimes(1);
    expect(hud.queryByTestId('lab-inspect-banner')).toBeNull();
    hud.unmount();
  });

  it('C. LabItemExplain shows Lv 1..5 upgrade track with Set-free glossary and unified 8s/12s Fast Match rule', () => {
    expect(labWordInfo('fast_set').meaning).toBe('Under 8s (12s on 4-trait floors; Match 1 always counts).');
    const run = createLabRunForFighter('Sly Fox', 6102);
    const about = explainSlot(run, { uid: 'w0', id: 'war-drum', level: 3 })!;
    const view = render(wrap(<ExplainHost about={about} />));
    expect(view.getByTestId('lab-item-explain-levels')).toBeTruthy();
    const wordsText = collectText(view.getByTestId('lab-item-explain-words'));
    expect(wordsText).toContain('Under 8s (12s on 4-trait floors; Match 1 always counts).');
    expect(wordsText).not.toMatch(/\bsets?\b/i);
    view.unmount();
  });

  it('D. LabTreasureChestModal prevents 1-heart soft-lock while keeping ? Info responsive on dimmed cards', () => {
    const chest: LabPendingTreasureChest = {
      id: 'r6-low-hearts',
      floor: 5,
      slotIndex: 4,
      peakRarity: 4,
      skipCoins: 25,
      choices: [
        { id: 'c0', kind: 'relic', itemId: 'glass-furnace', rarity: 4 },
        { id: 'c1', kind: 'relic', itemId: 'harvest-scythe', rarity: 3 },
        { id: 'c2', kind: 'weapon', itemId: 'flint-spark', rarity: 1 },
      ],
    };
    const lowRun = { ...createLabRunForFighter('Panda', 6103), hearts: 1, maxHearts: 5 };
    const onClaim = jest.fn();
    const view = render(wrap(<LabTreasureChestModal chest={chest} run={lowRun} onClaimChoice={onClaim} onSkipForCoins={noop} />));
    fireEvent.press(view.getByTestId('lab-treasure-choice-0'));
    fireEvent.press(view.getByTestId('lab-treasure-choice-1'));
    expect(onClaim).not.toHaveBeenCalled();

    fireEvent.press(view.getByTestId('lab-treasure-why-0'));
    const explain = within(view.getByTestId('lab-item-explain'));
    expect(explain.getByTestId('lab-item-explain-how')).toBeTruthy();
    fireEvent.press(explain.getByTestId('lab-item-explain-got-it'));

    fireEvent.press(view.getByTestId('lab-treasure-choice-2'));
    expect(onClaim).toHaveBeenCalledWith(2);
    view.unmount();
  });

  it('E. LabBuildDrawer hides Blast/Fire lane multipliers under Pure Optics Rig and labOwnedInfo preserves Lv & branch', () => {
    const base = createLabRunForFighter('Emperor Penguin', 6104);
    const opticsRun: LabRunState = {
      ...base,
      weapons: ['blast-powder', 'prismatic-ray'],
      weaponSlots: [
        { uid: 'w0', id: 'blast-powder', level: 4, evolvedBranch: 'B' },
        { uid: 'w1', id: 'prismatic-ray', level: 2 },
      ],
      evolvedWeapons: ['blast-powder'],
      evolvedBranches: { 'blast-powder': 'B' },
      relics: ['pure-optics-rig', 'copper-coil', 'inferno-core', 'optic-focus'],
    };
    const owned = labOwnedInfo(opticsRun, 'weapon:blast-powder');
    expect(owned).toMatchObject({ level: 4, branch: 'B' });
    expect(owned?.item.id).toBe('blast-powder');
    expect(labItemInfo('relic', 'union-nova-cannon')?.name).toBe('Nova Cannon');

    const drawer = render(wrap(<LabBuildDrawer visible initialTab="build" run={opticsRun} fight={null} onClose={noop} />));
    const laneText = collectText(drawer.getByTestId('lab-build-lane-mults'));
    expect(laneText).toContain('Laser');
    expect(laneText).not.toContain('Blast');
    expect(laneText).not.toContain('Fire');
    drawer.unmount();
  });
});
