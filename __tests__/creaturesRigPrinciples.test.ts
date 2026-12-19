/**
 * Regression & Disney-12-Principle tests covering Wave 2 Lane 2 fixes across:
 * - SkeletalRigRenderer, FaceRig, RigVfxLayer, emotions, emoteClips, character timing
 * - useCreatureMotion, CreatureDamageOverlay, FighterAvatar, EnemyAvatar, AlienStandeeRig
 * - WeaponAvatar and Wardrobe modals (StyleStoreModal, WardrobeUnlockModal, WardrobeUnlockView)
 */
import React from 'react';
import * as fs from 'fs';
import * as path from 'path';
import { act, render } from '@testing-library/react-native';
import { CHARACTERS, CHARACTERS_BY_ID, SkeletalRigRenderer, type RigReactionType } from '@/rig';
import { EMOTION_META } from '@/rig/emotions';
import { EMOTES } from '@/rig/emotes/emoteClips';
import { IDLE_LOOP } from '@/utils/motion';
import { FighterAvatar } from '@/components/fighters/FighterAvatar';
import { EnemyAvatar } from '@/components/enemies/EnemyAvatar';
import { WeaponAvatar } from '@/components/weapons/WeaponAvatar';
import { StyleStoreModal } from '@/components/wardrobe/StyleStoreModal';
import { WardrobeUnlockModal } from '@/components/wardrobe/WardrobeUnlockModal';
import { WardrobeStorage } from '@/rig/wardrobeStore';
import { wrapWardrobe } from './testUtils/audioFxTestHarness';

jest.mock('@/audio', () => ({
  sfx: jest.fn(),
  band: { inFight: false, cue: jest.fn(), audition: jest.fn(), auditionEvolution: jest.fn() },
  music: { play: jest.fn(), stop: jest.fn() },
  setMusicEnabled: jest.fn(),
  setSfxOverride: jest.fn(),
}));
jest.mock('@/utils/haptics', () => ({ triggerHaptic: jest.fn() }));
jest.mock('@/components/Icon', () => require('./testUtils/mockPresets').mockIconView());

const ROOT = path.resolve(__dirname, '..');
const readSrc = (rel: string) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

describe('Creatures, Skeletal Rig, Weapons & Wardrobe — 12 Animation Principles', () => {
  beforeEach(() => {
    WardrobeStorage.resetAll();
  });

  afterEach(() => {
    WardrobeStorage.resetAll();
    jest.useRealTimers();
  });

  describe('P0 #2/#3: Seam-free integer harmonics & smooth motion curves', () => {
    it('SkeletalRigRenderer uses integer harmonics on wrapped phases and has zero Math.abs(Math.sin) cusps', () => {
      const src = readSrc('src/rig/SkeletalRigRenderer.tsx');
      // Fractional multipliers on `% TAU` wrapped phases cause periodic snap seams on wrap.
      const fractionalPhaseRe = /\b(?:bPhase|wPhase|sPhase|sp|tailPhase|bobPhase)\s*\*\s*\d+\.\d+|\d+\.\d+\s*\*\s*(?:bPhase|wPhase|sPhase|sp|tailPhase|bobPhase)\b/g;
      expect(src.match(fractionalPhaseRe) ?? []).toEqual([]);
      expect(src).not.toMatch(/Math\.abs\(\s*Math\.sin\(/);
    });

    it('FaceRig uses integer harmonics on wrapped phase sp and evaluates star_eyes twinkle independently of clean blink', () => {
      const src = readSrc('src/rig/FaceRig.tsx');
      const fractionalSpRe = /\b(?:sp|fx)\s*\*\s*\d+\.\d+|\d+\.\d+\s*\*\s*(?:sp|fx)\b/g;
      expect(src.match(fractionalSpRe) ?? []).toEqual([]);
      // Inside useEyeBoxStyle, star_eyes (eyeAnimMode === 2) must run as a standalone `if`, not `else if` behind `useCleanBlinkArc`.
      const slotBlock = src.slice(src.indexOf('function useEyeBoxStyle'), src.indexOf('function useEyeSpinStyle'));
      expect(slotBlock).toContain('if (eyeAnimMode === 2)');
      expect(slotBlock).not.toMatch(/else if\s*\(\s*eyeAnimMode\s*===\s*2\s*\)/);
    });
  });

  describe('P1 #6: Zero per-frame closure allocations in worklet frame loops', () => {
    it('SkeletalRigRenderer and useCreatureMotion avoid .modify() closures inside useGuardedFrameCallback', () => {
      const rigSrc = readSrc('src/rig/SkeletalRigRenderer.tsx');
      const motionSrc = readSrc('src/components/creatures/useCreatureMotion.ts');
      expect(rigSrc).not.toMatch(/boneBuf\.modify\s*\(/);
      expect(rigSrc).not.toMatch(/const updateBuf\s*=/);
      expect(motionSrc).not.toMatch(/sim\.modify\s*\(/);
      expect(motionSrc).toMatch(/function stepSimInPlace\s*\(/);
    });
  });

  describe('P1 #9 & P2 #20: Non-linear emote easing & anti-twinning silhouettes', () => {
    it('emoteClips has zero linear-eased keyframes and breaks muscle_flex arm mirror twinning', () => {
      for (const emote of EMOTES) {
        for (const kf of emote.keyframes) {
          expect(kf.easing).not.toBe('linear');
        }
      }
      const flex = EMOTES.find((e) => e.id === 'muscle_flex');
      expect(flex).toBeDefined();
      const beat = flex?.keyframes.find((k) => Math.abs(k.t - 0.18) < 1e-6);
      expect(beat?.bones?.armBack?.rot).toBeDefined();
      expect(beat?.bones?.armFront?.rot).toBeDefined();
      expect(beat?.bones?.armBack?.rot).not.toBe(-(beat?.bones?.armFront?.rot ?? 0));
    });

    it('EMOTION_META breaks L === -R arm mirror twinning on focused, fired_up, mistake_oops, and pain_wince', () => {
      for (const id of ['focused', 'fired_up', 'mistake_oops', 'pain_wince'] as const) {
        const bias = EMOTION_META[id].poseBias;
        expect(bias?.armLRotDeg).toBeDefined();
        expect(bias?.armRRotDeg).toBeDefined();
        expect(bias?.armLRotDeg).not.toBe(-(bias?.armRRotDeg ?? 0));
      }
    });
  });

  describe('P2 #21: Breath cap & monotonic mass-class timing across all characters', () => {
    it('caps breathIntensity at IDLE_LOOP.creatureBreathMax (0.04) and orders heavy vs nimble cadence', () => {
      for (const c of CHARACTERS) {
        expect(c.motion.breathIntensity).toBeLessThanOrEqual(IDLE_LOOP.creatureBreathMax);
      }
      const heavyChars = CHARACTERS.filter((c) => c.massClass === 'heavy');
      const nimbleChars = CHARACTERS.filter((c) => c.massClass === 'nimble');
      expect(heavyChars.length).toBeGreaterThan(0);
      expect(nimbleChars.length).toBeGreaterThan(0);

      const minHeavyBreath = Math.min(...heavyChars.map((c) => c.motion.breathCycleMs));
      const maxNimbleBreath = Math.max(...nimbleChars.map((c) => c.motion.breathCycleMs));
      expect(minHeavyBreath).toBeGreaterThan(maxNimbleBreath);

      const maxHeavyTempo = Math.max(...heavyChars.map((c) => c.personality?.tempoScale ?? 1));
      const minNimbleTempo = Math.min(...nimbleChars.map((c) => c.personality?.tempoScale ?? 1));
      expect(maxHeavyTempo).toBeLessThan(minNimbleTempo);
    });
  });

  describe('P1 #4/#5: Skeletal rig reactions & coupled fighter ground shadow', () => {
    it('FighterAvatar renders live coupled fighter-ground-shadow via SkeletalRigRenderer', () => {
      const view = render(
        wrapWardrobe(
          React.createElement(FighterAvatar, {
            character: 'Orange Tabby',
            size: 96,
            animate: true,
          })
        )
      );
      expect(view.getByTestId('fighter-skeletal-rig')).toBeTruthy();
      expect(view.getByTestId('fighter-ground-shadow')).toBeTruthy();
      view.unmount();
    });

    it('SkeletalRigRenderer executes all combat and support reaction choreographies and cleans up cleanly', () => {
      const reactions: RigReactionType[] = [
        'throw', 'pain', 'joy', 'ecstatic', 'dizzy_joy', 'powerup',
        'entrance', 'heal', 'pet', 'relief', 'hint', 'silly', 'block', 'mistake',
      ];
      const char = CHARACTERS_BY_ID.axolotl;
      const view = render(
        React.createElement(SkeletalRigRenderer, {
          character: char,
          size: 112,
          animate: true,
          showShadow: true,
          shadowTestID: 'rig-test-shadow',
          reaction: null,
        })
      );
      expect(view.getByTestId('rig-test-shadow')).toBeTruthy();
      reactions.forEach((type, idx) => {
        view.rerender(
          React.createElement(SkeletalRigRenderer, {
            character: char,
            size: 112,
            animate: true,
            showShadow: true,
            shadowTestID: 'rig-test-shadow',
            reaction: {
              type,
              id: idx + 1,
              hitTier: type === 'pain' ? 2 : undefined,
              releaseMs: type === 'joy' || type === 'ecstatic' ? 180 : undefined,
            },
          })
        );
      });
      expect(() => view.unmount()).not.toThrow();
    });
  });

  describe('P2 #13/#14: WeaponAvatar & EnemyAvatar / AlienStandeeRig invariants', () => {
    it('WeaponAvatar uses staySequence (not trailing STAYS.reduceMotion) and renders across families', () => {
      const src = readSrc('src/components/weapons/WeaponAvatar.tsx');
      expect(src).toMatch(/\bstaySequence\s*\(/);
      expect(src).not.toMatch(/withSequence\([^)]*STAYS\.reduceMotion\s*\)/);

      const weapons = ['Blast Powder', 'Healing Sprout', 'Chrono Bell', 'Fire Tome', 'Chain Link'];
      for (const weapon of weapons) {
        const v = render(
          React.createElement(WeaponAvatar, {
            weapon,
            size: 64,
            triggerKey: 1,
          })
        );
        expect(() => v.unmount()).not.toThrow();
      }
    });

    it('EnemyAvatar renders coupled alien ground shadow and AlienStandeeRig centers rotation before foot-anchored squash', () => {
      const standeeSrc = readSrc('src/components/enemies/AlienStandeeRig.tsx');
      const rotIdx = standeeSrc.indexOf('{ rotate: `${bodyRotate.value + sway + slump * (11.5 + koTiltExtra)}deg` }');
      const anchorIdx = standeeSrc.indexOf('{ translateY: footAnchorY }');
      expect(rotIdx).toBeGreaterThan(-1);
      expect(anchorIdx).toBeGreaterThan(rotIdx);

      const view = render(
        React.createElement(EnemyAvatar, {
          enemy: 'Junk Rat',
          size: 96,
          hp: 10,
          maxHp: 20,
          animate: true,
          reaction: { type: 'rage_spin', id: 1 },
        })
      );
      expect(view.getByTestId('enemy-ground-shadow')).toBeTruthy();
      view.unmount();
    });
  });

  describe('P1 #8: Wardrobe modals preserve content during animated exit via useModalMotion', () => {
    it('StyleStoreHost does not short-circuit return null on close and StyleStoreModal stays mounted during exit', () => {
      const storeSrc = readSrc('src/components/wardrobe/StyleStoreModal.tsx');
      expect(storeSrc).not.toMatch(/if\s*\(\s*!isStoreOpen\s*\)\s*return\s+null/);

      jest.useFakeTimers();
      const onClose = jest.fn();
      const view = render(
        wrapWardrobe(
          React.createElement(StyleStoreModal, {
            visible: true,
            onClose,
            initialCharacter: 'orange_tabby',
            instantMotion: false,
          })
        )
      );
      expect(view.getByTestId('style-store-modal')).toBeTruthy();

      // Transition visible -> false: modal must remain mounted while exit animation plays
      // (non-interactive / hidden from screen readers during close, so query with includeHiddenElements).
      view.rerender(
        wrapWardrobe(
          React.createElement(StyleStoreModal, {
            visible: false,
            onClose,
            initialCharacter: 'orange_tabby',
            instantMotion: false,
          })
        )
      );
      expect(view.queryByTestId('style-store-modal', { includeHiddenElements: true })).toBeTruthy();

      // After exit duration elapses, modal unmounts cleanly.
      act(() => {
        jest.advanceTimersByTime(600);
      });
      expect(view.queryByTestId('style-store-modal', { includeHiddenElements: true })).toBeNull();
      view.unmount();
    });

    it('WardrobeUnlockModal preserves last assetKeys through animated exit and unmounts cleanly afterward', () => {
      jest.useFakeTimers();
      const onClose = jest.fn();
      const assets = ['cosmetic:propeller_beanie'] as const;
      const view = render(
        wrapWardrobe(
          React.createElement(WardrobeUnlockModal, {
            visible: true,
            assetKeys: assets,
            character: 'Axolotl',
            onClose,
            instantMotion: false,
          })
        )
      );
      expect(view.getByTestId('wardrobe-unlock-modal')).toBeTruthy();

      // Close modal while clearing assetKeys simultaneously — content must stay rendered during exit.
      view.rerender(
        wrapWardrobe(
          React.createElement(WardrobeUnlockModal, {
            visible: false,
            assetKeys: [],
            character: 'Axolotl',
            onClose,
            instantMotion: false,
          })
        )
      );
      expect(view.queryByTestId('wardrobe-unlock-modal', { includeHiddenElements: true })).toBeTruthy();

      act(() => {
        jest.advanceTimersByTime(600);
      });
      expect(view.queryByTestId('wardrobe-unlock-modal', { includeHiddenElements: true })).toBeNull();
      view.unmount();
    });
  });
});
