import fs from 'node:fs';
import path from 'node:path';
import React, { useEffect } from 'react';
import { Text, TouchableOpacity, View } from 'react-native';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import {
  SPOTLIGHT_CATALOG, SpotlightAppProvider, SpotlightHelpButton, SpotlightStorage, SpotlightTarget,
  buildSpotlightSvgPath, computeScrimBands, resolveDialogueDock, resolveHandPlacement,
  useSpotlight, useSpotlightTarget, type SpotlightContextValue,
} from '@/spotlight';
import { isCardMarked } from '@/adventure/engine/cardPredicates';
import {
  hazardKindOfCard, hazardTourIdForKind, isHazardCard, isSnareCard, isSpecialBonusCard,
  pickRelevantCombatTour, unionTargetRects, useCombatSpotlights,
} from '@/spotlight/useCombatSpotlights';
import { getLevel } from '@/adventure/data/levels';
import { createRun } from '@/adventure/engine/run';
import { measureSpotlightEntry } from '@/spotlight/SpotlightContext';
import { storage } from '@/utils/storage';
import { createNewSave, createSaveBefore } from '@/adventure/progress';
import { decodeFullSaveBackup, encodeFullSaveBackup, importFullSaveBackup } from '@/adventure/saveShare';
import { createInitialSpireMeta } from '@/spire/save';
import { useAutoSpotlight } from '@/spire/hooks/useAutoSpotlight';
import { mkCard, withWebGlobals } from './testUtils/audioFxTestHarness';
import type { Anchors } from '@/adventure/fx/anchors';
import type { LevelDef, RunState } from '@/adventure/types';
import type { Card, CharacterName } from '@/types';

jest.mock('@/components/Icon', () => require('./testUtils/mockPresets').mockIconTestIdText());
jest.mock('@/audio', () => ({
  sfx: jest.fn(),
  band: { setMood: jest.fn(), playScreenMusic: jest.fn(), stop: jest.fn(), audition: jest.fn() },
  music: { setMood: jest.fn(), playScreenMusic: jest.fn(), stop: jest.fn() },
}));
jest.mock('@/hooks/useReducedMotion', () => ({ useReducedMotion: () => false }));
jest.mock('@/components/fighters', () => require('./testUtils/mockPresets').mockFighterView());

const ICON_SRC = fs.readFileSync(path.join(process.cwd(), 'src/components/Icon.tsx'), 'utf8');
const VALID_ICONS = new Set([...ICON_SRC.slice(ICON_SRC.indexOf('const ICON_REGISTRY')).matchAll(/^\s*'([^']+)':/gm)].map(m => m[1]));
const SAFE_METRICS = { frame: { x: 0, y: 0, width: 375, height: 667 }, insets: { top: 20, right: 0, bottom: 16, left: 0 } };
const wrapCoach = (node: React.ReactElement, initialSpeaker?: CharacterName) => (
  <SafeAreaProvider initialMetrics={SAFE_METRICS}><SpotlightAppProvider initialSpeaker={initialSpeaker}>{node}</SpotlightAppProvider></SafeAreaProvider>
);
const getTour = (id: string) => SPOTLIGHT_CATALOG.find(t => t.id === id)!;
const stripSpecials = (c: Card): Card => ({
  ...c, bonusMoney: undefined, bonusPoints: undefined, holo: undefined, isWild: undefined, bounty: undefined,
  marked: undefined, snare: undefined, isFaceDown: undefined, isDud: undefined, hasBomb: undefined, hasCountdown: undefined, health: undefined,
});
const makeMockAnchors = (slotY = 320): Anchors => ({
  ref: () => () => undefined, rootRef: () => undefined,
  rect: (name: string) => ({ x: 10, y: name.startsWith('slot:') ? slotY : 120, w: 80, h: 100 }),
  measure: jest.fn(), bump: jest.fn(), onBump: () => () => undefined,
});
const SAMPLE_IGNITION = {
  id: 1, foeName: 'Dozy Bunny', lethal: false, isBossOrElite: false,
  math: { cards: 6, collateral: {}, flatBonus: 0, multiplier: 1, rainbow: false, extra: 0, hit: 6, diffTraits: 1, sinceLastMs: 1000, combo: 0 },
};

type Rect = { x: number; y: number; width: number; height: number };
const StaticTarget: React.FC<{ id: string; rect: Rect | null; enabled?: boolean }> = ({ id, rect, enabled = true }) => {
  const ref = useSpotlightTarget(id, { enabled, measure: async () => rect });
  return <View ref={ref} />;
};
const TargetHarness: React.FC<{ onApi: (c: SpotlightContextValue) => void; targets: { id: string; rect: Rect | null; enabled?: boolean }[]; children?: React.ReactNode }> = ({
  onApi, targets, children,
}) => {
  const ctx = useSpotlight();
  useEffect(() => { onApi(ctx); }, [ctx, onApi]);
  return <View>{targets.map((t, i) => <StaticTarget key={`${t.id}-${i}`} {...t} />)}{children}</View>;
};

const COMBAT_TARGET_RECTS: Record<'foe' | 'belt' | 'score' | 'idle', { id: string; rect: Rect }> = {
  foe: { id: 'combat:foe-bar', rect: { x: 20, y: 40, width: 320, height: 32 } },
  belt: { id: 'combat:weapon-belt', rect: { x: 10, y: 160, width: 320, height: 48 } },
  score: { id: 'combat:score-bar', rect: { x: 10, y: 120, width: 320, height: 28 } },
  idle: { id: 'combat:inactivity-bar', rect: { x: 24, y: 84, width: 220, height: 6 } },
};

const CombatProbe: React.FC<{
  run: RunState; level: LevelDef; anchors: Anchors; stageOriginRef: { current: View };
  evolutionCutInActive?: boolean; showDamageHud?: boolean; canInspectScoreBar?: boolean;
  showInactivityBar?: boolean; targets?: ('foe' | 'belt' | 'score' | 'idle')[]; onApi?: (c: SpotlightContextValue) => void;
}> = ({ run, level, anchors, stageOriginRef, evolutionCutInActive = false, showDamageHud, canInspectScoreBar, showInactivityBar, targets = ['foe'], onApi }) => {
  const ctx = useSpotlight();
  useEffect(() => { onApi?.(ctx); }, [ctx, onApi]);
  useCombatSpotlights({
    run, level, anchors, stageOriginRef, isCoop: false, practice: false, ended: false, opening: false, fxBusy: false,
    blockedByModal: false, showPassivesHud: false, evolutionCutInActive, showDamageHud, canInspectScoreBar, showInactivityBar,
  });
  return <View>{targets.map(k => <StaticTarget key={k} {...COMBAT_TARGET_RECTS[k]} />)}</View>;
};

describe('Spotlight Coach System', () => {
  beforeEach(() => { SpotlightStorage.resetAll(); });

  describe('Catalog integrity & coverage', () => {
    it('defines unique tour IDs, unique step IDs, valid icons, and proper corner placement', () => {
      const ids = new Set<string>();
      for (const tour of SPOTLIGHT_CATALOG) {
        expect(ids.has(tour.id)).toBe(false);
        ids.add(tour.id);
        expect(tour.steps.length).toBeGreaterThan(0);
        expect(tour.speakerPosition).toBe(tour.category === 'combat' ? 'combat-top-left' : 'menu-bottom-right');
        const stepIds = new Set<string>();
        for (const step of tour.steps) {
          expect(stepIds.has(step.stepId)).toBe(false);
          stepIds.add(step.stepId);
          expect(step.title.trim().length > 0 && step.body.trim().length > 0).toBe(true);
          if (step.ctaLabel) expect(step.ctaLabel.length).toBeLessThanOrEqual(16);
          if (step.badge) expect(step.badge.length).toBeLessThanOrEqual(tour.steps.length > 1 ? 13 : 15);
          if (step.icon) expect(VALID_ICONS.has(step.icon)).toBe(true);
          const copy = `${step.badge ?? ''} ${step.title} ${step.body}`;
          const copyWithoutWeaponNames = copy.replace(/\bRainbow Charm\b/g, '');
          expect(copyWithoutWeaponNames).not.toMatch(/\b(Trio|Stun|Stunned|Charm|click|woodland|lightning|Pink)\b/i);
          expect(copy).not.toMatch(/\bSets?\b/);
          expect(copy).not.toContain('×2.5');
          expect(copy).not.toContain('green Synergy');
        }
      }
    });

    it('covers all 56 active Adventure, Summit, Summit Peak, Combat, Per-Hazard, Evolutions, Swap Lenses, Forced Camp/Workshop, Pre-1-6 Belt Swap, Weapon Filters, Upgrades, Counter Bar, Bonus Cards, and Marked Cards topics', () => {
      expect(SPOTLIGHT_CATALOG).toHaveLength(56);
      const ids = new Set<string>(SPOTLIGHT_CATALOG.map(t => t.id));
      for (const removed of ['combat_midfight_shop', 'combat_midfight_levelup', 'combat_special_cards', 'combat_hazards_board', 'adv_cauldron_wager']) expect(ids.has(removed)).toBe(false);
      for (const id of [
        'combat_first_battle', 'combat_hearts_and_goals', 'combat_counter_bar', 'combat_counter_specific',
        'combat_marked_cards', 'combat_pinata_card', 'combat_gold_card', 'combat_power_holo_card',
        'combat_wild_card', 'combat_snare_card', 'combat_weapon_belt', 'combat_score_equation',
        'combat_score_modal', 'combat_evolution_charging', 'combat_evolution_ignited', 'combat_swap_triggered', 'combat_shading_surge',
        'combat_hazard_face_down', 'combat_hazard_bomb', 'combat_hazard_armor', 'combat_hazard_dud',
        'combat_inactivity_bar', 'combat_hints', 'combat_sacrifice_redraw', 'combat_passives_hud',
        'adv_map_intro', 'adv_camp_nudge', 'adv_camp_forced_map', 'adv_camp_forced_reforce',
        'adv_camp_forced_hub', 'adv_camp_forced_workshop', 'adv_level_preview', 'adv_preview_rainbow_swap',
        'adv_camp_hub', 'adv_camp_fighters', 'adv_bounty_board', 'adv_armory_and_evolutions',
        'adv_armory_evolutions', 'adv_swap_lenses_intro', 'adv_weapon_filters', 'adv_workshop_upgrades', 'spire_setup_intro', 'spire_map_intro',
        'spire_encounter_preview', 'spire_reward_draft', 'spire_shop_intro', 'spire_campfire_intro',
        'spire_mystery_event', 'spire_treasure_vault', 'spire_build_evolutions',
        'lab_shop_intro', 'lab_evo_intro', 'lab_pinata_auto', 'lab_marked_card', 'lab_hidden_chest', 'lab_floor_retry',
      ]) expect(ids.has(id)).toBe(true);

      const interactiveMenuTours = new Set([
        'adv_swap_lenses_intro',
        'adv_camp_forced_map',
        'adv_camp_forced_reforce',
        'adv_camp_forced_hub',
        'adv_camp_forced_workshop',
        'adv_preview_rainbow_swap',
      ]);
      for (const tour of SPOTLIGHT_CATALOG) if (tour.category !== 'combat' && !interactiveMenuTours.has(tour.id)) expect(tour.steps.every(s => s.interaction === 'pause')).toBe(true);

      const forcedWorkshop = getTour('adv_camp_forced_workshop');
      expect(forcedWorkshop.steps.map(s => s.targetId)).toEqual(['workshop:first-buyable', 'workshop:tough-hide']);
      expect(forcedWorkshop.steps[0].body).toMatch(/\+2 base damage/i);
      expect(forcedWorkshop.steps[1].body).toMatch(/\+1 extra Max Heart/i);

      const rainbowSwap = getTour('adv_preview_rainbow_swap');
      expect(rainbowSwap.steps.map(s => s.targetId)).toEqual(['preview:rainbow-swap']);
      expect(rainbowSwap.steps[0].body).toMatch(/Prism-Wing Zyl.*Rainbow Charm/i);

      const firstBattle = getTour('combat_first_battle');
      expect([firstBattle.steps.length, firstBattle.steps[0].targetId, firstBattle.steps[0].body.length <= 105]).toEqual([1, 'combat:foe-bar', true]);
      const goldCopy = `${getTour('combat_gold_card').steps[0].title} ${getTour('combat_gold_card').steps[0].body}`;
      expect(goldCopy).toMatch(/gold/i);
      expect(goldCopy).not.toMatch(/Holo|Power|Wild|\+3¢|for Camp/i);
      expect(getTour('combat_counter_bar').steps[1].body).not.toMatch(/\+16|×1\.35|\+8/);
      const faceDownCopy = `${getTour('combat_hazard_face_down').steps[0].title} ${getTour('combat_hazard_face_down').steps[0].body}`;
      expect(faceDownCopy).toMatch(/face-down/i);
      expect(faceDownCopy).not.toMatch(/Bomb|Countdown|Armor|Dud/i);
    });

    it('enforces calm non-pushy Camp Hub, Summit Setup, Map, Build, Bounty, and Preview tours', () => {
      expect(getTour('adv_camp_hub').steps.map(s => s.targetId)).toEqual(['camp:tab-workshop', 'camp:tab-armory']);
      for (const [id, targetId, expectPause, extra] of [
        ['adv_camp_fighters', 'camp:tab-fighters', true, {}],
        ['adv_armory_evolutions', 'armory:evolutions', true, {}],
        ['spire_setup_intro', 'spire:setup-fighters', true, { ctaLabel: 'Browse Fighters' }],
        ['spire_encounter_preview', 'spire:preview-parry', false, { allowFloatingFallback: false }],
        ['adv_bounty_board', 'bounty:first-card', false, { allowFloatingFallback: true }],
      ] as const) {
        const tour = getTour(id);
        expect([tour.steps.length, tour.steps[0].targetId]).toEqual([1, targetId]);
        if (expectPause) expect(tour.steps[0].interaction).toBe('pause');
        expect(tour.steps[0]).toMatchObject(extra);
      }

      const rewardTour = getTour('spire_reward_draft');
      expect([rewardTour.steps.every(s => s.interaction === 'pause'), rewardTour.steps.some(s => s.targetId === 'spire:reward-first-pick')]).toEqual([true, false]);
      expect(rewardTour.steps[0].body).toContain('color-coded Synergy');
      expect(rewardTour.steps[0].body).toContain('20 coins');

      const spireMapTour = getTour('spire_map_intro');
      expect(spireMapTour.steps.map(s => s.targetId)).toEqual(['spire:header-stats', 'spire:build-btn']);
      expect(spireMapTour.steps[1].body).not.toMatch(/all 3 are unlocked|reorder/i);

      const spireBuildCopy = getTour('spire_build_evolutions').steps.map(s => `${s.title} ${s.body}`).join(' ');
      expect(spireBuildCopy).not.toMatch(/reorder|all 3 Evolutions per weapon are unlocked/i);
      expect(spireBuildCopy).toContain('Elite');
      expect(getTour('combat_hints').steps[0].body).toContain('full 3-card match');
    });

    it('classifies Piñata, Snare, friendly weapons (Flint Spark, Fog Lantern, Thorn Bush), enemy hazards, and WILD special cards accurately', () => {
      const base = mkCard('c1', 'oval', 'red', 1);
      const pinata: Card = { ...base, health: 2, bounty: 3 };
      const snare: Card = { ...base, snare: 'right' };
      expect([isCardMarked(pinata), isHazardCard(pinata), isSnareCard(snare), isHazardCard(snare)]).toEqual([true, false, true, false]);
      for (const friendly of [{ onFire: true }, { isFaceDown: true, fogFlipAt: 8_000 }, { thornAt: 12_000 }]) expect(isHazardCard({ ...base, ...friendly })).toBe(false);

      for (const [patch, kind, tourId] of [
        [{ hasBomb: true }, 'bomb', 'combat_hazard_bomb'], [{ hasCountdown: true }, 'bomb', null],
        [{ isDud: true }, 'dud', 'combat_hazard_dud'], [{ isFaceDown: true }, 'face_down', 'combat_hazard_face_down'],
        [{ health: 3 }, 'armor', 'combat_hazard_armor'],
      ] as const) {
        const c = { ...base, ...patch };
        expect([isHazardCard(c), hazardKindOfCard(c)]).toEqual([true, kind]);
        if (tourId) expect(hazardTourIdForKind(kind)).toBe(tourId);
      }
      expect(pickRelevantCombatTour({ parryPhase: 'calm', hasHazard: true, hazardKind: 'face_down' })).toBe('combat_hazard_face_down');
      for (const special of [{ holo: true }, { isWild: true }, { bonusPoints: 5 }, { bonusMoney: 3 }]) expect(isSpecialBonusCard({ ...base, ...special })).toBe(true);
      expect(isSpecialBonusCard({ ...pinata, holo: true })).toBe(false);
    });

    it('unions multiple passive rects cleanly and picks relevant combat guide without getting stuck on calm Parry', () => {
      expect(unionTargetRects([{ x: 20, y: 100, width: 64, height: 24 }, null, { x: 92, y: 100, width: 70, height: 24 }]))
        .toEqual({ x: 20, y: 100, width: 142, height: 24 });
      expect(unionTargetRects([null, undefined])).toBeNull();
      for (const [input, expected] of [
        [{ parryPhase: 'windup', parryCounterKind: 'any', hasMarked: true }, 'combat_counter_bar'],
        [{ parryPhase: 'windup', parryCounterKind: 'color', hasMarked: true }, 'combat_counter_specific'],
        [{ parryPhase: 'calm', surgeActive: true, hasMarked: true }, 'combat_shading_surge'],
        [{ parryPhase: 'calm', hasEvolvedWeapon: true, hasSnare: true }, 'combat_evolution_ignited'],
        [{ parryPhase: 'calm', hasSnare: true, hasHazard: true, hazardKind: 'bomb' }, 'combat_snare_card'],
        [{ parryPhase: 'calm', hasHazard: true, hazardKind: 'bomb', hasMarked: true }, 'combat_hazard_bomb'],
        [{ parryPhase: 'calm', hasInactivityBar: true, hasMarked: true }, 'combat_inactivity_bar'],
        [{ parryPhase: 'calm', hasPinata: true, hasMarked: true }, 'combat_pinata_card'],
        [{ parryPhase: 'calm', hasMarked: true, hasWeapons: true }, 'combat_marked_cards'],
        [{ parryPhase: 'calm', hasChargingEvolution: true, hasWeapons: true }, 'combat_evolution_charging'],
        [{ parryPhase: 'calm', hasSpecial: true, specialKind: 'wild', hasWeapons: true }, 'combat_wild_card'],
        [{ parryPhase: 'calm', hasWeapons: true }, 'combat_weapon_belt'],
        [{ parryPhase: 'calm', isFirstLevel: true }, 'combat_first_battle'],
        [{ parryPhase: 'calm', isFirstLevel: false }, 'combat_score_equation'],
        [{ parryPhase: 'calm', isFirstLevel: false, showDamageHud: true, canInspectScoreBar: true }, 'combat_score_modal'],
        [{ parryPhase: 'calm', isFirstLevel: false, hasHearts: true }, 'combat_hearts_and_goals'],
      ] as [Parameters<typeof pickRelevantCombatTour>[0], string][]) {
        expect(pickRelevantCombatTour(input)).toBe(expected);
      }
    });
  });

  describe('Pure geometry (cutout path, 4-band interactive scrim, corner dodge & hand)', () => {
    const screen = { width: 375, height: 667 };
    const insets = { top: 20, right: 0, bottom: 16, left: 0 };

    it('builds a valid evenodd SVG cutout path with inner rounded rect', () => {
      const svgPath = buildSpotlightSvgPath(screen, { x: 40, y: 200, width: 295, height: 44, radius: 12 });
      expect(svgPath).toContain('M0 0 H375 V667 H0 Z');
      expect(svgPath).toContain('A12 12');
    });

    it('computes 4 non-overlapping scrim bands leaving the target hole open for real clicks', () => {
      expect(computeScrimBands({ x: 50, y: 200, width: 120, height: 60 }, screen)).toEqual({
        top: { x: 0, y: 0, width: 375, height: 200 }, bottom: { x: 0, y: 260, width: 375, height: 407 },
        left: { x: 0, y: 200, width: 50, height: 60 }, right: { x: 170, y: 200, width: 205, height: 60 },
      });
    });

    it('keeps combat speaker TOP-LEFT by default and dodges to bottom-left only when target is in the top band', () => {
      expect(resolveDialogueDock('combat-top-left', { x: 100, y: 380, width: 90, height: 110 }, screen, insets)).toMatchObject({ avatarSide: 'left', vertical: 'top', dodged: false });
      expect(resolveDialogueDock('combat-top-left', { x: 20, y: 44, width: 335, height: 32 }, screen, insets)).toMatchObject({ avatarSide: 'left', vertical: 'bottom', dodged: true });
    });

    it('keeps menu speaker BOTTOM-RIGHT by default and dodges to top-right when target is near the bottom', () => {
      expect(resolveDialogueDock('menu-bottom-right', { x: 20, y: 90, width: 335, height: 80 }, screen, insets)).toMatchObject({ avatarSide: 'right', vertical: 'bottom', dodged: false });
      expect(resolveDialogueDock('menu-bottom-right', { x: 20, y: 580, width: 335, height: 54 }, screen, insets)).toMatchObject({ avatarSide: 'right', vertical: 'top', dodged: true });
    });

    it('places the pointing hand cleanly inside screen bounds', () => {
      const hole = { x: 120, y: 560, width: 140, height: 48 };
      const hand = resolveHandPlacement(hole, screen, resolveDialogueDock('menu-bottom-right', hole, screen, insets));
      expect(hand.x >= 8 && hand.x <= screen.width - 44 && hand.y >= 8 && hand.y <= screen.height - 44).toBe(true);
    });
  });

  describe('Shared MMKV persistence', () => {
    it('tracks seen guides, supports disabling all guides, restores cleanly, and round-trips through saveShare', () => {
      expect(SpotlightStorage.hasSeen('combat_counter_bar')).toBe(false);
      SpotlightStorage.markSeen('combat_counter_bar');
      SpotlightStorage.setDisabled(true);
      expect([SpotlightStorage.hasSeen('combat_counter_bar'), SpotlightStorage.isDisabled()]).toEqual([true, true]);

      const code = encodeFullSaveBackup(createNewSave(), createInitialSpireMeta(), null, SpotlightStorage.get());
      const decoded = decodeFullSaveBackup(code);
      expect(decoded.ok).toBe(true);
      if (decoded.ok) expect([decoded.spotlight?.seenIds.includes('combat_counter_bar'), decoded.spotlight?.disabledAll]).toEqual([true, true]);

      SpotlightStorage.resetAll();
      expect([SpotlightStorage.hasSeen('combat_counter_bar'), SpotlightStorage.isDisabled()]).toEqual([false, false]);
      expect(importFullSaveBackup(code).ok).toBe(true);
      expect([SpotlightStorage.hasSeen('combat_counter_bar'), SpotlightStorage.isDisabled()]).toEqual([true, true]);
      SpotlightStorage.resetAll();
      expect([SpotlightStorage.hasSeen('combat_counter_bar'), SpotlightStorage.isDisabled()]).toEqual([false, false]);
    });
  });

  describe('End-to-end provider, interactive tap-target, smart gating & exit-all', () => {
    const Harness: React.FC<{ onReady: (ctx: SpotlightContextValue) => void; onCampPress?: () => void }> = ({ onReady, onCampPress }) => {
      const ctx = useSpotlight();
      useEffect(() => { onReady(ctx); }, [ctx, onReady]);
      const parryRef = useSpotlightTarget('combat:parry-bar', { measure: async () => ({ x: 16, y: 260, width: 343, height: 26 }) });
      const campRef = useSpotlightTarget('map:camp-btn', { measure: async () => ({ x: 240, y: 580, width: 110, height: 52 }) });
      return (
        <View>
          <View ref={parryRef} testID="harness-parry" />
          <View ref={campRef}>
            <TouchableOpacity testID="harness-camp-btn" onPress={() => { ctx.notifyTargetActivated('map:camp-btn'); onCampPress?.(); }}>
              <Text>Camp</Text>
            </TouchableOpacity>
          </View>
          <SpotlightTarget id="unused:slot"><Text>Plain slot</Text></SpotlightTarget>
          <SpotlightHelpButton tourId="combat_counter_bar" testID="harness-help-btn" />
        </View>
      );
    };

    it('runs a multi-step combat tour with speaker on the LEFT, marks seen, and blocks repeat auto-trigger', async () => {
      let api!: SpotlightContextValue;
      const utils = render(wrapCoach(<Harness onReady={c => { api = c; }} />, 'Sly Fox'));

      act(() => { expect(api.triggerTour('combat_counter_bar')).toBe(true); });
      await waitFor(() => { expect(utils.getByTestId('spotlight-overlay')).toBeTruthy(); });
      expect([Boolean(utils.getByTestId('spotlight-speaker-left')), Boolean(utils.getByText('Incoming Enemy Attack!'))]).toEqual([true, true]);

      fireEvent.press(utils.getByTestId('spotlight-next'));
      await waitFor(() => { expect(utils.getByText(/Gold Zone = Huge Explosion!/)).toBeTruthy(); });
      fireEvent.press(utils.getByTestId('spotlight-next'));
      await waitFor(() => { expect(utils.queryByTestId('spotlight-overlay')).toBeNull(); });
      expect(SpotlightStorage.hasSeen('combat_counter_bar')).toBe(true);

      act(() => { expect(api.triggerTour('combat_counter_bar')).toBe(false); });
      fireEvent.press(utils.getByTestId('harness-help-btn'));
      await waitFor(() => { expect(utils.getByTestId('spotlight-overlay')).toBeTruthy(); });
    });

    it('runs a calm pause menu tour with speaker on the RIGHT, no voice.hello prefix, and smart gating', async () => {
      let api!: SpotlightContextValue;
      const utils = render(wrapCoach(<Harness onReady={c => { api = c; }} />, 'Corgi'));
      act(() => { expect(api.triggerTour('adv_camp_nudge', { when: () => false })).toBe(false); });
      act(() => { expect(api.triggerTour('adv_camp_nudge', { when: () => true })).toBe(true); });

      await waitFor(() => { expect(utils.getByTestId('spotlight-overlay')).toBeTruthy(); });
      expect([Boolean(utils.getByTestId('spotlight-speaker-right')), utils.queryByTestId('spotlight-pointing-hand')]).toEqual([true, null]);
      expect(utils.getByText('You unlocked Coins and the Workshop! Visit Camp anytime to power up your Weapons and spend Coins.')).toBeTruthy();

      fireEvent.press(utils.getByTestId('spotlight-next'));
      await waitFor(() => { expect(utils.queryByTestId('spotlight-overlay')).toBeNull(); });
      expect(SpotlightStorage.hasSeen('adv_camp_nudge')).toBe(true);
    });

    it('enforces 280ms scrim-tap debounce while keeping explicit Next immediate', async () => {
      let now = 10_000;
      const nowSpy = jest.spyOn(Date, 'now').mockImplementation(() => now);
      try {
        let api!: SpotlightContextValue;
        const utils = render(wrapCoach(<Harness onReady={c => { api = c; }} />, 'Sly Fox'));
        act(() => { expect(api.triggerTour('combat_counter_bar')).toBe(true); });
        await waitFor(() => { expect(utils.getByTestId('spotlight-scrim')).toBeTruthy(); });

        now += 50;
        fireEvent.press(utils.getByTestId('spotlight-scrim'));
        expect(utils.getByText('Incoming Enemy Attack!')).toBeTruthy();

        now += 300;
        fireEvent.press(utils.getByTestId('spotlight-scrim'));
        await waitFor(() => { expect(utils.getByText(/Gold Zone = Huge Explosion!/)).toBeTruthy(); });
        fireEvent.press(utils.getByTestId('spotlight-next'));
        await waitFor(() => { expect(utils.queryByTestId('spotlight-overlay')).toBeNull(); });
      } finally { nowSpy.mockRestore(); }
    });

    it('never marks a tour seen when target measurement fails, scopes dismissTransient(tourId), stacks targets, and shields forced tours', async () => {
      let api!: SpotlightContextValue;
      const renderStack = (mountSecondCamp: boolean) => wrapCoach(
        <TargetHarness onApi={c => { api = c; }} targets={[
          { id: 'camp:tab-fighters', rect: null },
          { id: 'combat:parry-bar', rect: { x: 16, y: 260, width: 343, height: 26 } },
          { id: 'map:camp-btn', rect: { x: 240, y: 580, width: 110, height: 52 } },
          { id: 'map:camp-btn', rect: { x: 120, y: 500, width: 110, height: 52 }, enabled: mountSecondCamp },
        ]} />
      );
      const utils = render(renderStack(true));
      expect(api.hasTarget('map:camp-btn')).toBe(true);
      utils.rerender(renderStack(false));
      expect(api.hasTarget('map:camp-btn')).toBe(true);

      act(() => { expect(api.triggerTour('adv_camp_fighters')).toBe(true); });
      await waitFor(() => { expect(api.isActive).toBe(false); }, { timeout: 2500 });
      expect(SpotlightStorage.hasSeen('adv_camp_fighters')).toBe(false);

      act(() => { expect(api.triggerTour('adv_camp_nudge', { force: true })).toBe(true); });
      await waitFor(() => { expect(api.session?.tour.id).toBe('adv_camp_nudge'); });
      act(() => { expect(api.triggerTour('combat_counter_bar')).toBe(false); });
      expect(api.session?.tour.id).toBe('adv_camp_nudge');

      act(() => { api.dismissTransient('combat_counter_bar'); });
      expect(api.isActive).toBe(true);
      act(() => { api.dismissTransient('adv_camp_nudge'); });
      expect([api.isActive, SpotlightStorage.hasSeen('adv_camp_nudge')]).toEqual([false, false]);
    });

    it('lets the player turn off tips via "Turn off tips" and blocks all future auto-guides', async () => {
      let api!: SpotlightContextValue;
      const utils = render(wrapCoach(<Harness onReady={c => { api = c; }} />));
      act(() => { expect(api.triggerTour('combat_counter_bar')).toBe(true); });
      await waitFor(() => { expect(utils.getByTestId('spotlight-exit-all')).toBeTruthy(); });
      expect(utils.getByText('Turn off tips')).toBeTruthy();
      fireEvent.press(utils.getByTestId('spotlight-exit-all'));
      await waitFor(() => { expect(utils.queryByTestId('spotlight-overlay')).toBeNull(); });
      expect(SpotlightStorage.isDisabled()).toBe(true);
      act(() => { expect(api.triggerTour('adv_camp_nudge')).toBe(false); });
      act(() => { api.resetAllGuides(); });
      expect(SpotlightStorage.isDisabled()).toBe(false);
    });

    it('paces 1-1 after first match, unblocks Piñata after Marked, skips Evo spotlight after CutIn, excludes run.replacing, and fires ONLY combat_hazard_face_down on 1-4', async () => {
      const anchors = makeMockAnchors(320);
      const stageOriginRef = { current: { measureInWindow: (cb: (x: number, y: number, w: number, h: number) => void) => cb(0, 0, 375, 667) } as unknown as View };
      let api!: SpotlightContextValue;
      const probe = (props: Omit<React.ComponentProps<typeof CombatProbe>, 'anchors' | 'stageOriginRef' | 'onApi'>) =>
        wrapCoach(<CombatProbe showDamageHud {...props} anchors={anchors} stageOriginRef={stageOriginRef} onApi={c => { api = c; }} />);
      const runCase = async (seen: string[], props: Omit<React.ComponentProps<typeof CombatProbe>, 'anchors' | 'stageOriginRef' | 'onApi'>, check: (u: ReturnType<typeof render>) => Promise<void>) => {
        SpotlightStorage.resetAll();
        if (seen.length) SpotlightStorage.markManySeen(seen);
        const u = render(probe(props));
        try { await check(u); } finally { u.unmount(); }
      };

      const lvl11 = getLevel('1-1');
      const run11Base = createRun(lvl11, createNewSave(), { seed: 11 });
      const run11Zero: RunState = { ...run11Base, matches: 0, board: run11Base.board.map(stripSpecials) };
      await runCase([], { run: run11Zero, level: lvl11 }, async u => {
        await waitFor(() => { expect(api.isActive).toBe(false); });
        expect(SpotlightStorage.hasSeen('combat_first_battle')).toBe(false);
        u.rerender(probe({ run: { ...run11Zero, matches: 1 }, level: lvl11 }));
        await waitFor(() => { expect(u.getByText('Knock Out the Foe!')).toBeTruthy(); });
      });

      await runCase(['combat_first_battle'], {
        run: { ...run11Base, matches: 1, board: run11Base.board.map((c, i) => (i === 0 ? { ...stripSpecials(c), bonusMoney: 3 } : stripSpecials(c))), lastSetIgnition: SAMPLE_IGNITION },
        level: lvl11,
      }, async () => {
        await waitFor(() => { expect(api.isActive).toBe(false); });
        expect([SpotlightStorage.hasSeen('combat_gold_card'), SpotlightStorage.hasSeen('combat_score_equation')]).toEqual([false, false]);
      });

      const lvl12 = getLevel('1-2');
      const run12Base = createRun(lvl12, createSaveBefore('1-2'), { seed: 12 });
      await runCase(['combat_marked_cards'], {
        run: { ...run12Base, matches: 0, weapons: [], board: run12Base.board.map((c, i) => (i === 1 ? { ...stripSpecials(c), bounty: 3, health: 2 } : stripSpecials(c))) },
        level: lvl12,
      }, async u => { await waitFor(() => { expect(u.getByText('Party Time: Crack the Piñata!')).toBeTruthy(); }); });

      const seen14 = ['combat_hearts_and_goals', 'combat_weapon_belt', 'combat_marked_cards', 'combat_score_equation'];
      const lvl14 = getLevel('1-4');
      const run14Base = createRun(lvl14, createSaveBefore('1-4'), { seed: 14 });
      const cleanBoard14 = run14Base.board.map(stripSpecials);
      await runCase(seen14, {
        run: { ...run14Base, matches: 1, replacing: [cleanBoard14[0].id], board: cleanBoard14.map((c, i) => (i === 0 ? { ...c, bonusMoney: 3 } : c)) },
        level: lvl14,
      }, async () => {
        await waitFor(() => { expect(api.isActive).toBe(false); });
        expect(SpotlightStorage.hasSeen('combat_gold_card')).toBe(false);
      });

      await runCase(seen14, {
        run: { ...run14Base, matches: 3, replacing: [], board: cleanBoard14.map((c, i) => (i === 2 ? { ...c, isFaceDown: true } : c)) },
        level: lvl14,
      }, async u => {
        await waitFor(() => { expect(u.getByText('Face-Down Card!')).toBeTruthy(); });
        expect(u.queryByText(/Bomb|Armor|Dud/i)).toBeNull();
      });

      const run14Evo: RunState = {
        ...run14Base, matches: 2, replacing: [], board: cleanBoard14,
        weaponEvolutions: [{
          weaponId: 'blast-powder', evoId: 'blast-powder:chain-fuse', phase: 'active', progress: 1, target: 1,
          almostReady: false, activeRemainingMs: 10_000, durationMs: 10_000, cooldownRemainingMs: 0, triggersCount: 1, permanent: false, ascensionTier: 0,
        }],
      };
      await runCase(seen14, { run: run14Evo, level: lvl14, evolutionCutInActive: true }, async u => {
        u.rerender(probe({ run: run14Evo, level: lvl14, evolutionCutInActive: false }));
        await waitFor(() => { expect(api.isActive).toBe(false); });
        expect(SpotlightStorage.hasSeen('combat_evolution_ignited')).toBe(false);
      });

      const run12Hud: RunState = {
        ...run12Base, matches: 1, hearts: 3, maxHearts: 3,
        features: new Set([...run12Base.features, 'gear', 'hints']), stats: { ...run12Base.stats, hints: 2 },
        board: run12Base.board.map((c, i) => (i === 0 ? { ...stripSpecials(c), bonusMoney: 3 } : stripSpecials(c))), lastSetIgnition: SAMPLE_IGNITION,
      };
      await runCase(['combat_pinata_card', 'combat_marked_cards'], { run: run12Hud, level: lvl12, targets: ['belt', 'score'] }, async u => {
        await waitFor(() => { expect(api.session?.tour.id).toBe('combat_hearts_and_goals'); });
        act(() => { api.skip(); });
        u.rerender(probe({ run: { ...run12Hud, matches: 2 }, level: lvl12, targets: ['belt', 'score'] }));
        await waitFor(() => { expect(api.session?.tour.id).toBe('combat_weapon_belt'); });
        act(() => { api.skip(); });
        u.rerender(probe({ run: { ...run12Hud, matches: 3 }, level: lvl12, targets: ['belt', 'score'] }));
        await waitFor(() => { expect(api.isActive).toBe(false); });
        for (const unseen of ['combat_score_equation', 'combat_score_modal', 'combat_gold_card', 'combat_hints']) expect(SpotlightStorage.hasSeen(unseen)).toBe(false);
      });

      const lvl15 = getLevel('1-5');
      const save15 = {
        ...createNewSave(), stars: { '1-1': 3, '1-2': 3, '1-3': 3, '1-4': 3 },
        charms: ['blast-powder', 'pinata', 'prismatic-ray', 'snowball'], unlockedWeapons: ['blast-powder', 'pinata', 'prismatic-ray', 'snowball'],
      };
      const run15Base = createRun(lvl15, save15, { seed: 7 });
      await runCase(['combat_hearts_and_goals', 'combat_weapon_belt', 'combat_score_equation'], {
        run: { ...run15Base, matches: 1, board: run15Base.board.map(stripSpecials), lastSetIgnition: SAMPLE_IGNITION },
        level: lvl15, canInspectScoreBar: true, targets: ['score'],
      }, async () => { await waitFor(() => { expect(api.session?.tour.id).toBe('combat_score_modal'); }); });

      const eqTour = getTour('combat_score_equation');
      expect(eqTour.steps[0].interaction).toBe('pause');
      expect(eqTour.steps[0].body).not.toMatch(/tap this damage bar/i);
    });

    it('useAutoSpotlight keeps its delay timer stable when speaker changes and scopes dismissTransient by tourId', async () => {
      jest.useFakeTimers();
      try {
        const AutoProbe: React.FC<{ speaker: CharacterName; enabled: boolean; onApi: (c: SpotlightContextValue) => void }> = ({ speaker, enabled, onApi }) => {
          useAutoSpotlight({ tourId: 'spire_setup_intro', speaker, enabled, delayMs: 450, dismissWhenDisabled: true, dismissOnUnmount: true });
          return (
            <TargetHarness onApi={onApi} targets={[
              { id: 'spire:setup-fighters', rect: { x: 16, y: 120, width: 340, height: 220 } },
              { id: 'combat:parry-bar', rect: { x: 16, y: 260, width: 340, height: 26 } },
            ]} />
          );
        };
        let api!: SpotlightContextValue;
        const u = render(wrapCoach(<AutoProbe speaker="Orange Tabby" enabled onApi={c => { api = c; }} />));
        act(() => { jest.advanceTimersByTime(300); });
        u.rerender(wrapCoach(<AutoProbe speaker="Sly Fox" enabled onApi={c => { api = c; }} />));
        act(() => { jest.advanceTimersByTime(160); });
        expect([api.isActive, api.session?.tour.id, api.session?.speaker]).toEqual([true, 'spire_setup_intro', 'Sly Fox']);

        act(() => { api.skip(); api.triggerTour('combat_counter_bar', { force: true }); });
        u.rerender(wrapCoach(<AutoProbe speaker="Sly Fox" enabled={false} onApi={c => { api = c; }} />));
        expect(api.session?.tour.id).toBe('combat_counter_bar');
        u.unmount();
      } finally { jest.useRealTimers(); }
    });

    it('measures thin bars like Pounce-Bloop combat:inactivity-bar on Web, fires once, and never loops on unmeasurable targets', async () => {
      await withWebGlobals({
        window: {
          innerWidth: 375, innerHeight: 667, addEventListener: jest.fn(), removeEventListener: jest.fn(),
          getComputedStyle: () => ({ overflow: 'visible', overflowX: 'visible', overflowY: 'visible' }),
        },
      }, async () => {
        const measureRect = (id: string, rect: { left: number; top: number; width: number; height: number }) =>
          measureSpotlightEntry({ id, ref: { current: { isConnected: true, getBoundingClientRect: () => rect } as unknown as View } });
        expect(await measureRect('combat:inactivity-bar', { left: 24, top: 84, width: 220, height: 4 })).toEqual({ x: 24, y: 84, width: 220, height: 4 });
        expect(await measureRect('map:camp-btn', { left: 24, top: 663, width: 160, height: 40 })).toBeNull();
        expect(await measureRect('combat:inactivity-bar', { left: 24, top: 84, width: 220, height: 1 })).toBeNull();

        SpotlightStorage.markManySeen(['combat_counter_bar', 'combat_pinata_card', 'combat_marked_cards']);
        const lvl15F = getLevel('1-5F');
        const run15F = createRun(lvl15F, { ...createSaveBefore('1-6'), unlockedFighters: ['Orange Tabby', 'Sly Fox'] }, { seed: 15 });
        const stageOriginRef = { current: { getBoundingClientRect: () => ({ left: 0, top: 0, width: 375, height: 667 }) } as unknown as View };

        let api!: SpotlightContextValue;
        const view = render(wrapCoach(
          <CombatProbe run={run15F} level={lvl15F} anchors={makeMockAnchors(120)} stageOriginRef={stageOriginRef} showInactivityBar targets={['idle']} onApi={c => { api = c; }} />
        ));
        try {
          await waitFor(() => { expect(view.getByText('Restless Foe — Keep Matching!')).toBeTruthy(); });
          expect(SpotlightStorage.hasSeen('combat_inactivity_bar')).toBe(true);
          act(() => { api.dismissTransient('combat_inactivity_bar'); });
          await waitFor(() => { expect(api.isActive).toBe(false); });
          act(() => { expect(api.triggerTour('combat_inactivity_bar')).toBe(false); });
          expect(api.isActive).toBe(false);
        } finally { view.unmount(); }
      });
    });

    it('circuit-breaks unmeasurable targets, prevents repeat after dismissTransient/preemption/same-tick trigger, and guards silent storage drop', async () => {
      let api!: SpotlightContextValue;
      const view = render(wrapCoach(
        <TargetHarness onApi={c => { api = c; }} targets={[
          { id: 'combat:inactivity-bar', rect: null },
          { id: 'combat:weapon-belt', rect: { x: 16, y: 180, width: 280, height: 44 } },
          { id: 'combat:parry-bar', rect: { x: 16, y: 260, width: 343, height: 26 } },
        ]} />
      ));

      act(() => { expect(api.triggerTour('combat_inactivity_bar')).toBe(true); });
      await waitFor(() => { expect(api.isActive).toBe(false); }, { timeout: 2500 });
      expect(SpotlightStorage.hasSeen('combat_inactivity_bar')).toBe(false);
      act(() => { expect(api.triggerTour('combat_inactivity_bar')).toBe(false); });

      act(() => { expect(api.triggerTour('combat_inactivity_bar', { force: true })).toBe(true); });
      await waitFor(() => { expect(api.isActive).toBe(true); });
      act(() => { api.dismissTransient('combat_inactivity_bar'); });

      act(() => { expect([api.triggerTour('combat_weapon_belt'), api.triggerTour('combat_weapon_belt')]).toEqual([true, false]); });
      await waitFor(() => { expect([api.session?.tour.id, api.session?.measuring]).toEqual(['combat_weapon_belt', false]); });

      act(() => { expect(api.triggerTour('combat_counter_bar')).toBe(true); });
      await waitFor(() => { expect([api.session?.tour.id, api.session?.measuring]).toEqual(['combat_counter_bar', false]); });
      expect([SpotlightStorage.hasSeen('combat_weapon_belt'), SpotlightStorage.hasSeen('combat_counter_bar')]).toEqual([true, true]);

      act(() => { api.dismissTransient(); });
      expect(api.isActive).toBe(false);
      act(() => { expect([api.triggerTour('combat_weapon_belt'), api.triggerTour('combat_counter_bar')]).toEqual([false, false]); });

      const [origSet, origGet] = [storage.set, storage.getString];
      try {
        storage.set = jest.fn();
        storage.getString = jest.fn(() => undefined);
        SpotlightStorage.markSeen('adv_bounty_board');
        expect(SpotlightStorage.hasSeen('adv_bounty_board')).toBe(true);
      } finally { storage.set = origSet; storage.getString = origGet; SpotlightStorage.resetAll(); }
      view.unmount();
    });
  });
});
