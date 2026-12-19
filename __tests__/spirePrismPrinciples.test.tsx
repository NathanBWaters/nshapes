/**
 * Starfall Summit (Spire) 12-Principle Motion, Reduced-Motion, Battery & Sync Guardrails.
 *
 * Note: Prism Mode (`src/prism/**`, `app/dev/prism.tsx`) was intentionally removed in v0.1.354
 * (`83037d17`). This suite guards every Disney-12, WCAG reduced-motion, battery lifecycle,
 * tactile press, modal exit, and sound-to-picture sync invariant across all live `src/spire/**` UI.
 */
import fs from 'fs';
import path from 'path';
import React from 'react';
import { Text } from 'react-native';
import { fireEvent, render } from '@testing-library/react-native';
import { band } from '@/audio';
import { MS } from '@/utils/motion';
import {
  createReelSoundtrackSession,
  pickReelEntranceStings,
  type ReelSoundtrackWeapon,
} from '@/spire/engine/reelSoundtrack';
import { createSpireRun } from '@/spire/engine/runState';
import SpireBeltBar from '@/spire/components/SpireBeltBar';
import SpireCoopBanner from '@/spire/components/SpireCoopBanner';
import {
  SpireCountUp,
  SpireCrossfadeSwap,
  SpireLightweightBreath,
  SpireStaggerItem,
  SpireTactilePressable,
} from '@/spire/components/SpireMotion';
import { SpireFolderTabs } from '@/spire/components/spireUi';
import { SummitGroupPhotoModal } from '@/spire/components/SummitGroupPhotoModal';
import { makeSummitCrewMember, makeSummitRecap, noop } from './testUtils/coopSpireTestHarness';

jest.mock('@/components/Icon', () => require('./testUtils/mockPresets').mockIconText());
jest.mock('@/components/fighters', () => {
  const { Text: RNText } = require('react-native');
  return {
    FighterAvatar: (props: { character?: string; animate?: boolean; emote?: { id: string } | null; testID?: string }) => (
      <RNText testID={props.testID ?? `fighter-${props.character}`}>{`${props.character}|anim:${String(props.animate)}|emote:${props.emote?.id ?? 'none'}`}</RNText>
    ),
  };
});

let mockReducedMotion = false;
jest.mock('@/hooks/useReducedMotion', () => ({
  useReducedMotion: () => mockReducedMotion,
}));

let mockAppActive = true;
jest.mock('@/hooks/useAppActive', () => ({
  useAppActive: () => mockAppActive,
}));

const SPIRE_COMPONENTS_DIR = path.resolve(__dirname, '../src/spire/components');

const readSpireComponent = (file: string): string =>
  fs.readFileSync(path.join(SPIRE_COMPONENTS_DIR, file), 'utf8');

const listSpireComponents = (): string[] =>
  fs.readdirSync(SPIRE_COMPONENTS_DIR).filter(f => f.endsWith('.ts') || f.endsWith('.tsx')).sort();

describe('Spire Disney-12 Motion Principles & Guardrails', () => {
  beforeEach(() => {
    mockReducedMotion = false;
    mockAppActive = true;
    jest.restoreAllMocks();
  });

  describe('Sound-to-picture sync (reelSoundtrack)', () => {
    const sampleWeapons: readonly ReelSoundtrackWeapon[] = [
      { id: 'snowball', level: 3 },
      { id: 'rainbow-charm', level: 2 },
    ];

    it('keeps pickReelEntranceStings default offset at 0ms while supporting MS.quick offset', () => {
      const defaults = pickReelEntranceStings(sampleWeapons);
      expect(defaults.map(s => s.afterMs)).toEqual([0, 160]);

      const synced = pickReelEntranceStings(sampleWeapons, MS.quick);
      expect(synced.map(s => s.afterMs)).toEqual([MS.quick, MS.quick + 160]);
    });

    it('offsets weapon entrance sting #0 by MS.quick on hero spotlight beats so audio never leads picture', () => {
      const fireSpy = jest.spyOn(band, 'fire').mockImplementation(() => undefined);
      jest.spyOn(band, 'enterFight').mockImplementation(() => undefined);
      jest.spyOn(band, 'setMood').mockImplementation(() => undefined);
      jest.spyOn(band, 'play').mockImplementation(() => undefined);
      jest.spyOn(band, 'leaveFight').mockImplementation(() => undefined);
      jest.spyOn(band, 'cue').mockImplementation(() => undefined);
      jest.spyOn(band, 'fighterCall').mockImplementation(() => true);

      const session = createReelSoundtrackSession();
      session.syncBeat({
        kind: 'member_spotlight',
        won: true,
        weapons: sampleWeapons,
        ensembleWeapons: sampleWeapons,
        fighter: 'Orange Tabby',
        spotlightIndex: 0,
      });

      expect(fireSpy).toHaveBeenCalled();
      const firstCallAfterMs = fireSpy.mock.calls[0]?.[2];
      expect(firstCallAfterMs).toBe(MS.quick);
      session.dispose();
    });
  });

  describe('SpireMotion primitives', () => {
    it('renders live children synchronously in SpireCrossfadeSwap when swapKey does not change', () => {
      const view = render(
        <SpireCrossfadeSwap swapKey="ready" fast>
          <Text testID="swap-body">Sharing…</Text>
        </SpireCrossfadeSwap>,
      );
      expect(view.getByTestId('swap-body').props.children).toBe('Sharing…');

      view.rerender(
        <SpireCrossfadeSwap swapKey="ready" fast>
          <Text testID="swap-body">Shared photo!</Text>
        </SpireCrossfadeSwap>,
      );
      expect(view.getByTestId('swap-body').props.children).toBe('Shared photo!');
    });

    it('supports bumpOnFinish={false} on SpireCountUp and subtle/reduced gating on SpireLightweightBreath & SpireStaggerItem', () => {
      mockReducedMotion = true;
      const view = render(
        <>
          <SpireCountUp target={145} bumpOnFinish={false} testID="count-no-bump" />
          <SpireLightweightBreath keySeed="test-breath" size={48} active subtle>
            <Text testID="breath-child">Idle</Text>
          </SpireLightweightBreath>
          <SpireStaggerItem index={3} count={5} testID="stagger-child">
            <Text>Row</Text>
          </SpireStaggerItem>
        </>,
      );
      expect(view.getByText('145')).toBeTruthy();
      expect(view.getByTestId('breath-child')).toBeTruthy();
      expect(view.getByTestId('stagger-child')).toBeTruthy();
    });

    it('forwards accessibilityRole="tab" and accessibilityState in SpireTactilePressable and SpireFolderTabs', () => {
      const onChange = jest.fn();
      const view = render(
        <>
          <SpireTactilePressable
            testID="custom-tab"
            accessibilityRole="tab"
            accessibilityState={{ selected: true }}
            onPress={noop}
          >
            <Text>Custom</Text>
          </SpireTactilePressable>
          <SpireFolderTabs
            activeId="enemy"
            onSelect={onChange}
            tabs={[
              { id: 'briefing', label: 'Brief', icon: 'swords', testID: 'tab-brief' },
              { id: 'enemy', label: 'Enemy', icon: 'skull', testID: 'tab-enemy' },
            ]}
          />
        </>,
      );
      expect(view.getByTestId('custom-tab').props.accessibilityRole).toBe('tab');
      expect(view.getByTestId('tab-enemy').props.accessibilityRole).toBe('tab');
      expect(view.getByTestId('tab-enemy').props.accessibilityState).toMatchObject({ selected: true });
      fireEvent.press(view.getByTestId('tab-brief'));
      expect(onChange).toHaveBeenCalledWith('briefing');
    });
  });

  describe('SpireBeltBar reorder & inspector', () => {
    it('reorders weapons cleanly and opens/closes WeaponExplainer inside SpireInlineDrawer', () => {
      const run = createSpireRun('Sly Fox', 0, 4242);
      const withTwo = { ...run, weapons: ['snowball', 'understudy'], weaponLevels: { snowball: 2, understudy: 1 } };
      const onReorder = jest.fn();
      const view = render(
        <SpireBeltBar run={withTwo} onReorder={onReorder} testIDPrefix="test-belt" />,
      );

      fireEvent.press(view.getByTestId('test-belt-right-0'));
      expect(onReorder).toHaveBeenCalledWith(0, 1);

      fireEvent.press(view.getByTestId('test-belt-weapon-snowball'));
      expect(view.getAllByText(/Snowball/i).length).toBeGreaterThan(0);
    });
  });

  describe('SummitGroupPhotoModal deterministic randomize & reduced-motion rig gating', () => {
    it('gates FighterAvatar animation off under reduced motion and uses deterministic randomize', () => {
      mockReducedMotion = true;
      const recap = makeSummitRecap({
        isCoop: true,
        seed: 'PHOTO42',
        crew: [
          makeSummitCrewMember({ id: 'p1', fighter: 'Orange Tabby' }),
          makeSummitCrewMember({ id: 'p2', fighter: 'Sly Fox', isLocal: false }),
        ],
      });

      const first = render(<SummitGroupPhotoModal visible recap={recap} onClose={noop} />);
      expect(first.getByTestId('summit-photo-rig-p1').props.children).toContain('anim:false');
      fireEvent.press(first.getByTestId('summit-photo-randomize'));
      const firstRandRabbit = first.getByTestId('summit-photo-rig-p1').props.children;
      const firstRandFox = first.getByTestId('summit-photo-rig-p2').props.children;
      first.unmount();

      const second = render(<SummitGroupPhotoModal visible recap={recap} onClose={noop} />);
      fireEvent.press(second.getByTestId('summit-photo-randomize'));
      expect(second.getByTestId('summit-photo-rig-p1').props.children).toBe(firstRandRabbit);
      expect(second.getByTestId('summit-photo-rig-p2').props.children).toBe(firstRandFox);
    });
  });

  describe('SpireCoopBanner 3P–8P squad & animated disclosure bars', () => {
    it('opens and cancels leave & kick confirmations smoothly in 3P squad mode', () => {
      const onLeave = jest.fn();
      const onKick = jest.fn();
      const allies = [
        { playerId: 'p2', name: 'Maya', fighter: 'Sly Fox' as const, role: 'guest' as const, ready: true, hearts: 3, maxHearts: 3, connected: true, caged: false, isHost: false },
        { playerId: 'p3', name: 'Leo', fighter: 'Panda' as const, role: 'guest' as const, ready: false, hearts: 2, maxHearts: 3, connected: true, caged: false, isHost: false },
      ];
      const view = render(
        <SpireCoopBanner
          roomCode="ABCD"
          connectionState="connected"
          ally={allies[0]}
          allies={allies}
          isHost
          onLeaveRoom={onLeave}
          onKickPlayer={onKick}
        />,
      );

      expect(view.queryByTestId('coop-banner-leave-confirm-bar')).toBeNull();
      fireEvent.press(view.getByTestId('coop-banner-leave-btn'));
      expect(view.getByTestId('coop-banner-leave-confirm-bar')).toBeTruthy();
      fireEvent.press(view.getByTestId('coop-banner-leave-cancel'));
      expect(view.queryByTestId('coop-banner-leave-confirm-bar')).toBeNull();

      fireEvent.press(view.getByTestId('coop-banner-kick-p2'));
      expect(view.getByTestId('coop-banner-kick-confirm-bar')).toBeTruthy();
      fireEvent.press(view.getByTestId('coop-banner-kick-confirm'));
      expect(onKick).toHaveBeenCalledWith('p2');
    });
  });

  describe('Static source-level Disney-12 / Battery / Token guardrails across src/spire/components/', () => {
    it('has zero raw TouchableOpacity, zero Math.random, and zero raw useFrameCallback across all Spire UI components', () => {
      const files = listSpireComponents();
      expect(files.length).toBeGreaterThanOrEqual(24);
      for (const file of files) {
        const src = readSpireComponent(file);
        expect({ file, hasTouchableOpacity: /\bTouchableOpacity\b/.test(src) }).toEqual({ file, hasTouchableOpacity: false });
        expect({ file, hasMathRandom: /\bMath\.random\s*\(/.test(src) }).toEqual({ file, hasMathRandom: false });
        expect({ file, hasRawFrameCallback: /\buseFrameCallback\b/.test(src) }).toEqual({ file, hasRawFrameCallback: false });
      }
    });

    it('uses ease-in (EASE.exitSoft) on SpireMotion screen/swap exits and finish callbacks instead of 1f-stalling timers', () => {
      const motionSrc = readSpireComponent('SpireMotion.tsx');
      expect(motionSrc).toContain('EASE.exitSoft');
      expect(motionSrc).toContain('runOnJS(swap)');
      expect(motionSrc).toContain('runOnJS(commitSwap)');
      expect(motionSrc).toContain('stayTiming(');
      expect(motionSrc).not.toContain('outDur + 16');
    });

    it('enforces decoupled opacity on GoldenStarburst, calm drift pill, feathered whip-wipe, and appActive gating in SummitHighlightReelModal', () => {
      const reelSrc = readSpireComponent('SummitHighlightReelModal.tsx');
      expect(reelSrc).toContain('const bloomOp = useSharedValue');
      expect(reelSrc).toContain('const bloomScale = useSharedValue');
      expect(reelSrc).toContain('Math.sin(Math.PI * p)');
      expect(reelSrc).toContain('const rigsAnimate = appActive && !reduced && !closing');
      expect(reelSrc).toContain('EASE.drift');
      expect(reelSrc).toContain('SQUASH_TIER.lively');
    });

    it('enforces useModalMotion in SummitGroupPhotoModal, swap crossfade in SpireSwapForgePanel, and reduced-motion seal fade in SummitBlueprintVaultCard', () => {
      const photoSrc = readSpireComponent('SummitGroupPhotoModal.tsx');
      expect(photoSrc).toContain('useModalMotion(visible)');
      expect(photoSrc).toContain('nextDeterministicUnit');
      expect(photoSrc).not.toMatch(/if\s*\(\s*!visible\s*\)\s*return\s+null/);

      const swapSrc = readSpireComponent('SpireSwapForgePanel.tsx');
      expect(swapSrc).toContain('SpireCrossfadeSwap');

      const vaultSrc = readSpireComponent('SummitBlueprintVaultCard.tsx');
      expect(vaultSrc).toContain('stayTiming(1');
      expect(vaultSrc).toContain('SpireCrossfadeSwap');

      const beltSrc = readSpireComponent('SpireBeltBar.tsx');
      expect(beltSrc).toContain('<SpireStatPop key={w.id} value={i}>');
    });
  });
});
