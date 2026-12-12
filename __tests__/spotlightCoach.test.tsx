import fs from 'node:fs';
import path from 'node:path';
import React, { useEffect } from 'react';
import { Platform, Text, TouchableOpacity, View } from 'react-native';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import {
  SPOTLIGHT_CATALOG,
  SpotlightAppProvider,
  SpotlightHelpButton,
  SpotlightStorage,
  SpotlightTarget,
  buildSpotlightSvgPath,
  computeScrimBands,
  resolveDialogueDock,
  resolveHandPlacement,
  useSpotlight,
  useSpotlightTarget,
  type SpotlightContextValue,
} from '@/spotlight';
import { isCardMarked } from '@/adventure/engine/cardPredicates';
import {
  hazardKindOfCard,
  hazardTourIdForKind,
  isHazardCard,
  isSnareCard,
  isSpecialBonusCard,
  pickRelevantCombatTour,
  unionTargetRects,
  useCombatSpotlights,
} from '@/spotlight/useCombatSpotlights';
import { getLevel } from '@/adventure/data/levels';
import { createRun } from '@/adventure/engine/run';
import { measureSpotlightEntry } from '@/spotlight/SpotlightContext';
import { storage } from '@/utils/storage';
import { createNewSave, createSaveBefore } from '@/adventure/progress';
import { decodeFullSaveBackup, encodeFullSaveBackup, importFullSaveBackup } from '@/adventure/saveShare';
import { createInitialSpireMeta } from '@/spire/save';
import { useAutoSpotlight } from '@/spire/hooks/useAutoSpotlight';
import type { Anchors } from '@/adventure/fx/anchors';
import type { LevelDef, RunState } from '@/adventure/types';
import type { Card, CharacterName } from '@/types';

jest.mock('@/components/Icon', () => {
  const ReactActual = require('react');
  const { Text: RNText } = require('react-native');
  return function MockIcon({ name }: { name: string }) {
    return ReactActual.createElement(RNText, { testID: `icon-${name}` }, name);
  };
});

jest.mock('@/audio', () => ({
  sfx: jest.fn(),
  band: { setMood: jest.fn(), playScreenMusic: jest.fn(), stop: jest.fn(), audition: jest.fn() },
  music: { setMood: jest.fn(), playScreenMusic: jest.fn(), stop: jest.fn() },
}));

jest.mock('@/hooks/useReducedMotion', () => ({ useReducedMotion: () => false }));

jest.mock('@/components/fighters', () => {
  const ReactActual = require('react');
  const { View: RNView } = require('react-native');
  return {
    FighterAvatar: ({ testID, character }: { testID?: string; character: string }) =>
      ReactActual.createElement(RNView, { testID, accessibilityLabel: `fighter-avatar-${character}` }),
  };
});

const ICON_SRC = fs.readFileSync(path.join(process.cwd(), 'src/components/Icon.tsx'), 'utf8');
const VALID_ICONS = new Set(
  [...ICON_SRC.slice(ICON_SRC.indexOf('const ICON_REGISTRY')).matchAll(/^\s*'([^']+)':/gm)].map(m => m[1])
);

const SAFE_METRICS = {
  frame: { x: 0, y: 0, width: 375, height: 667 },
  insets: { top: 20, right: 0, bottom: 16, left: 0 },
};

describe('Spotlight Coach System', () => {
  beforeEach(() => {
    SpotlightStorage.resetAll();
  });

  describe('Catalog integrity & coverage', () => {
    it('defines unique tour IDs, unique step IDs, valid icons, and proper corner placement', () => {
      const ids = new Set<string>();
      for (const tour of SPOTLIGHT_CATALOG) {
        expect(ids.has(tour.id)).toBe(false);
        ids.add(tour.id);
        expect(tour.steps.length).toBeGreaterThan(0);

        if (tour.category === 'combat') {
          expect(tour.speakerPosition).toBe('combat-top-left');
        } else {
          expect(tour.speakerPosition).toBe('menu-bottom-right');
        }

        const stepIds = new Set<string>();
        for (const step of tour.steps) {
          expect(stepIds.has(step.stepId)).toBe(false);
          stepIds.add(step.stepId);
          expect(step.title.trim().length).toBeGreaterThan(0);
          expect(step.body.trim().length).toBeGreaterThan(0);
          if (step.ctaLabel) {
            expect(step.ctaLabel.length).toBeLessThanOrEqual(16);
          }
          if (step.icon) {
            expect(VALID_ICONS.has(step.icon)).toBe(true);
          }
          // Canonical terminology & accuracy guardrails across all tours (never "Set"/"Sets" for a match!)
          const copy = `${step.badge ?? ''} ${step.title} ${step.body}`;
          expect(copy).not.toMatch(/\b(Trio|Stun|Stunned|Charm|click|woodland|lightning)\b/i);
          expect(copy).not.toMatch(/\bSets?\b/);
          expect(copy).not.toContain('×2.5');
          expect(copy).not.toContain('green Synergy');
        }
      }
    });

    it('covers all 44 active Adventure, Summit, Combat, Per-Hazard, Evolutions, Upgrades, Counter Bar, Bonus Cards, and Marked Cards topics with zero pushy menu tap-targets', () => {
      expect(SPOTLIGHT_CATALOG).toHaveLength(44);
      const ids = new Set<string>(SPOTLIGHT_CATALOG.map(t => t.id));
      expect(ids.has('combat_midfight_shop')).toBe(false);
      expect(ids.has('combat_midfight_levelup')).toBe(false);
      expect(ids.has('combat_special_cards')).toBe(false);
      expect(ids.has('combat_hazards_board')).toBe(false);
      for (const required of [
        'combat_first_battle',
        'combat_hearts_and_goals',
        'combat_counter_bar',
        'combat_counter_specific',
        'combat_marked_cards',
        'combat_pinata_card',
        'combat_gold_card',
        'combat_power_holo_card',
        'combat_wild_card',
        'combat_snare_card',
        'combat_weapon_belt',
        'combat_score_equation',
        'combat_score_modal',
        'combat_evolution_charging',
        'combat_evolution_ignited',
        'combat_shading_surge',
        'combat_hazard_face_down',
        'combat_hazard_bomb',
        'combat_hazard_armor',
        'combat_hazard_dud',
        'combat_inactivity_bar',
        'combat_hints',
        'combat_graces',
        'combat_sacrifice_redraw',
        'combat_passives_hud',
        'adv_map_intro',
        'adv_camp_nudge',
        'adv_level_preview',
        'adv_cauldron_wager',
        'adv_camp_hub',
        'adv_camp_fighters',
        'adv_bounty_board',
        'adv_armory_and_evolutions',
        'adv_armory_evolutions',
        'adv_workshop_upgrades',
        'spire_setup_intro',
        'spire_map_intro',
        'spire_encounter_preview',
        'spire_reward_draft',
        'spire_shop_intro',
        'spire_campfire_intro',
        'spire_mystery_event',
        'spire_treasure_vault',
        'spire_build_evolutions',
      ]) {
        expect(ids.has(required)).toBe(true);
      }

      // Zero pushy tap-target lockouts on any Adventure or Summit menu tour
      for (const tour of SPOTLIGHT_CATALOG) {
        if (tour.category !== 'combat') {
          expect(tour.steps.every(s => s.interaction === 'pause')).toBe(true);
        }
      }

      // 1-1 First Battle is trimmed to 1 crisp step on the foe HP bar
      const firstBattle = SPOTLIGHT_CATALOG.find(t => t.id === 'combat_first_battle')!;
      expect(firstBattle.steps).toHaveLength(1);
      expect(firstBattle.steps[0].targetId).toBe('combat:foe-bar');
      expect(firstBattle.steps[0].body.length).toBeLessThanOrEqual(105);

      // Gold card tour ONLY explains Gold coins (no +3¢ / for Camp! / Holo / Power / Wild)
      const goldTour = SPOTLIGHT_CATALOG.find(t => t.id === 'combat_gold_card')!;
      const goldCopy = `${goldTour.steps[0].title} ${goldTour.steps[0].body}`;
      expect(goldCopy).toMatch(/gold/i);
      expect(goldCopy).not.toMatch(/Holo|Power|Wild|\+3¢|for Camp/i);

      // Counter Bar Step 2 uses plain Mom-readable English (no math soup)
      const counterTour = SPOTLIGHT_CATALOG.find(t => t.id === 'combat_counter_bar')!;
      expect(counterTour.steps[1].body).not.toMatch(/\+16|×1\.35|\+8/);

      // Face-Down hazard tour ONLY describes Face-Down cards (never Bombs, Countdowns, Armor, or Duds!)
      const faceDownTour = SPOTLIGHT_CATALOG.find(t => t.id === 'combat_hazard_face_down')!;
      const faceDownCopy = `${faceDownTour.steps[0].title} ${faceDownTour.steps[0].body}`;
      expect(faceDownCopy).toMatch(/face-down/i);
      expect(faceDownCopy).not.toMatch(/Bomb|Countdown|Armor|Dud/i);
    });

    it('enforces calm non-pushy Camp Hub, Summit Setup, Map, Build, Bounty, and Preview tours', () => {
      // User Nit #1: adv_camp_hub focuses on Workshop + Armory (Fighters moved to adv_camp_fighters)
      const campHub = SPOTLIGHT_CATALOG.find(t => t.id === 'adv_camp_hub')!;
      expect(campHub.steps.map(s => s.targetId)).toEqual(['camp:tab-workshop', 'camp:tab-armory']);
      const campFighters = SPOTLIGHT_CATALOG.find(t => t.id === 'adv_camp_fighters')!;
      expect(campFighters.steps).toHaveLength(1);
      expect(campFighters.steps[0].targetId).toBe('camp:tab-fighters');
      expect(campFighters.steps[0].interaction).toBe('pause');

      const armoryEvos = SPOTLIGHT_CATALOG.find(t => t.id === 'adv_armory_evolutions')!;
      expect(armoryEvos.steps).toHaveLength(1);
      expect(armoryEvos.steps[0].targetId).toBe('armory:evolutions');
      expect(armoryEvos.steps[0].interaction).toBe('pause');

      // User Nit #2: spire_setup_intro is 1 calm pause step on spire:setup-fighters (NO spire:setup-start!)
      const spireSetup = SPOTLIGHT_CATALOG.find(t => t.id === 'spire_setup_intro')!;
      expect(spireSetup.steps).toHaveLength(1);
      expect(spireSetup.steps[0].targetId).toBe('spire:setup-fighters');
      expect(spireSetup.steps[0].interaction).toBe('pause');
      expect(spireSetup.steps[0].ctaLabel).toBe('Browse Fighters');

      const rewardTour = SPOTLIGHT_CATALOG.find(t => t.id === 'spire_reward_draft')!;
      expect(rewardTour.steps.every(s => s.interaction === 'pause')).toBe(true);
      expect(rewardTour.steps.some(s => s.targetId === 'spire:reward-first-pick')).toBe(false);
      expect(rewardTour.steps[0].body).toContain('color-coded Synergy');
      expect(rewardTour.steps[0].body).toContain('20¢');

      const spireMapTour = SPOTLIGHT_CATALOG.find(t => t.id === 'spire_map_intro')!;
      expect(spireMapTour.steps.map(s => s.targetId)).toEqual(['spire:header-stats', 'spire:build-btn']);
      expect(spireMapTour.steps[1].body).not.toMatch(/all 3 are unlocked|reorder/i);

      const spireBuildTour = SPOTLIGHT_CATALOG.find(t => t.id === 'spire_build_evolutions')!;
      const spireBuildCopy = spireBuildTour.steps.map(s => `${s.title} ${s.body}`).join(' ');
      expect(spireBuildCopy).not.toMatch(/reorder|all 3 Evolutions per weapon are unlocked/i);
      expect(spireBuildCopy).toContain('Elite');

      const spirePreview = SPOTLIGHT_CATALOG.find(t => t.id === 'spire_encounter_preview')!;
      expect(spirePreview.steps).toHaveLength(1);
      expect(spirePreview.steps[0].targetId).toBe('spire:preview-parry');
      expect(spirePreview.steps[0].allowFloatingFallback).toBe(false);

      const bountyTour = SPOTLIGHT_CATALOG.find(t => t.id === 'adv_bounty_board')!;
      expect(bountyTour.steps).toHaveLength(1);
      expect(bountyTour.steps[0].targetId).toBe('bounty:first-card');
      expect(bountyTour.steps[0].allowFloatingFallback).toBe(true);

      const cauldronTour = SPOTLIGHT_CATALOG.find(t => t.id === 'adv_cauldron_wager')!;
      expect(cauldronTour.steps[0].body).toContain('2×');
      expect(cauldronTour.steps[0].body.length).toBeLessThanOrEqual(105);

      const hintsTour = SPOTLIGHT_CATALOG.find(t => t.id === 'combat_hints')!;
      expect(hintsTour.steps[0].body).toContain('full 3-card match');
    });

    it('classifies Piñata, Snare, friendly weapons (Flint Spark, Fog Lantern, Thorn Bush), enemy hazards, and WILD special cards accurately', () => {
      const baseCard: Card = {
        id: 'c1',
        shape: 'oval',
        color: 'red',
        number: 1,
        shading: 'solid',
        selected: false,
      };
      // Friendly Piñata (has health: 2 AND bounty: 3) must trigger Marked, NEVER Hazard!
      const pinata: Card = { ...baseCard, health: 2, bounty: 3 };
      expect(isCardMarked(pinata)).toBe(true);
      expect(isHazardCard(pinata)).toBe(false);

      // Snare trap has its own dedicated warning (never match directly!) and is NOT lumped into hazards
      const snare: Card = { ...baseCard, snare: 'right' };
      expect(isSnareCard(snare)).toBe(true);
      expect(isHazardCard(snare)).toBe(false);

      // Friendly weapons (Flint Spark fire, Fog Lantern face-down, Thorn Bush thorns) are NOT enemy hazards
      expect(isHazardCard({ ...baseCard, onFire: true })).toBe(false);
      expect(isHazardCard({ ...baseCard, isFaceDown: true, fogFlipAt: 8_000 })).toBe(false);
      expect(isHazardCard({ ...baseCard, thornAt: 12_000 })).toBe(false);

      // Enemy hazards (Bomb, Countdown, Dud, Enemy Face-Down, Enemy Armor) ARE classified as hazards AND mapped to single-hazard tours
      expect(isHazardCard({ ...baseCard, hasBomb: true })).toBe(true);
      expect(hazardKindOfCard({ ...baseCard, hasBomb: true })).toBe('bomb');
      expect(hazardTourIdForKind('bomb')).toBe('combat_hazard_bomb');

      expect(isHazardCard({ ...baseCard, hasCountdown: true })).toBe(true);
      expect(hazardKindOfCard({ ...baseCard, hasCountdown: true })).toBe('bomb');

      expect(isHazardCard({ ...baseCard, isDud: true })).toBe(true);
      expect(hazardKindOfCard({ ...baseCard, isDud: true })).toBe('dud');
      expect(hazardTourIdForKind('dud')).toBe('combat_hazard_dud');

      expect(isHazardCard({ ...baseCard, isFaceDown: true })).toBe(true);
      expect(hazardKindOfCard({ ...baseCard, isFaceDown: true })).toBe('face_down');
      expect(hazardTourIdForKind('face_down')).toBe('combat_hazard_face_down');

      expect(isHazardCard({ ...baseCard, health: 3 })).toBe(true);
      expect(hazardKindOfCard({ ...baseCard, health: 3 })).toBe('armor');
      expect(hazardTourIdForKind('armor')).toBe('combat_hazard_armor');

      expect(
        pickRelevantCombatTour({ parryPhase: 'calm', hasHazard: true, hazardKind: 'face_down' })
      ).toBe('combat_hazard_face_down');

      // Special bonus cards (Holo, WILD, +5 Power, +3¢ Gold) exclude marked/snare/hazard
      expect(isSpecialBonusCard({ ...baseCard, holo: true })).toBe(true);
      expect(isSpecialBonusCard({ ...baseCard, isWild: true })).toBe(true);
      expect(isSpecialBonusCard({ ...baseCard, bonusPoints: 5 })).toBe(true);
      expect(isSpecialBonusCard({ ...baseCard, bonusMoney: 3 })).toBe(true);
      expect(isSpecialBonusCard({ ...pinata, holo: true })).toBe(false);
    });

    it('unions multiple passive rects cleanly and picks relevant combat guide without getting stuck on calm Parry', () => {
      expect(
        unionTargetRects([
          { x: 20, y: 100, width: 64, height: 24 },
          null,
          { x: 92, y: 100, width: 70, height: 24 },
        ])
      ).toEqual({ x: 20, y: 100, width: 142, height: 24 });
      expect(unionTargetRects([null, undefined])).toBeNull();

      // Active windup triggers generic or specific Counter-Parry tour
      expect(
        pickRelevantCombatTour({ parryPhase: 'windup', parryCounterKind: 'any', hasMarked: true })
      ).toBe('combat_counter_bar');
      expect(
        pickRelevantCombatTour({ parryPhase: 'windup', parryCounterKind: 'color', hasMarked: true })
      ).toBe('combat_counter_specific');

      // Calm or Staggered Parry must NOT block fallthrough to Surge, Evolved, Snare, Hazard, Inactivity, Piñata, Marked, Charging Evo, Special, or Belt
      expect(
        pickRelevantCombatTour({ parryPhase: 'calm', surgeActive: true, hasMarked: true })
      ).toBe('combat_shading_surge');
      expect(
        pickRelevantCombatTour({ parryPhase: 'staggered', hasEvolvedWeapon: true, hasSnare: true })
      ).toBe('combat_evolution_ignited');
      expect(
        pickRelevantCombatTour({ parryPhase: 'calm', hasSnare: true, hasHazard: true, hazardKind: 'bomb' })
      ).toBe('combat_snare_card');
      expect(
        pickRelevantCombatTour({ parryPhase: 'calm', hasHazard: true, hazardKind: 'bomb', hasMarked: true })
      ).toBe('combat_hazard_bomb');
      expect(
        pickRelevantCombatTour({ parryPhase: 'calm', hasInactivityBar: true, hasMarked: true })
      ).toBe('combat_inactivity_bar');
      expect(
        pickRelevantCombatTour({ parryPhase: 'calm', hasPinata: true, hasMarked: true })
      ).toBe('combat_pinata_card');
      expect(
        pickRelevantCombatTour({ parryPhase: 'calm', hasMarked: true, hasWeapons: true })
      ).toBe('combat_marked_cards');
      expect(
        pickRelevantCombatTour({ parryPhase: 'calm', hasChargingEvolution: true, hasWeapons: true })
      ).toBe('combat_evolution_charging');
      expect(
        pickRelevantCombatTour({ parryPhase: 'calm', hasSpecial: true, specialKind: 'wild', hasWeapons: true })
      ).toBe('combat_wild_card');
      expect(
        pickRelevantCombatTour({ parryPhase: 'calm', hasWeapons: true })
      ).toBe('combat_weapon_belt');
      expect(pickRelevantCombatTour({ parryPhase: 'calm', isFirstLevel: true })).toBe('combat_first_battle');
      // Non-1-1 levels NEVER fall back to combat_first_battle
      expect(pickRelevantCombatTour({ parryPhase: 'calm', isFirstLevel: false })).toBe('combat_score_equation');
      expect(
        pickRelevantCombatTour({ parryPhase: 'calm', isFirstLevel: false, showDamageHud: true, canInspectScoreBar: true })
      ).toBe('combat_score_modal');
      expect(pickRelevantCombatTour({ parryPhase: 'calm', isFirstLevel: false, hasHearts: true })).toBe(
        'combat_hearts_and_goals'
      );
    });
  });

  describe('Pure geometry (cutout path, 4-band interactive scrim, corner dodge & hand)', () => {
    const screen = { width: 375, height: 667 };
    const insets = { top: 20, right: 0, bottom: 16, left: 0 };

    it('builds a valid evenodd SVG cutout path with inner rounded rect', () => {
      const path = buildSpotlightSvgPath(screen, {
        x: 40,
        y: 200,
        width: 295,
        height: 44,
        radius: 12,
      });
      expect(path).toContain('M0 0 H375 V667 H0 Z');
      expect(path).toContain('A12 12');
    });

    it('computes 4 non-overlapping scrim bands leaving the target hole open for real clicks', () => {
      const hole = { x: 50, y: 200, width: 120, height: 60 };
      const bands = computeScrimBands(hole, screen);
      expect(bands.top).toEqual({ x: 0, y: 0, width: 375, height: 200 });
      expect(bands.bottom).toEqual({ x: 0, y: 260, width: 375, height: 407 });
      expect(bands.left).toEqual({ x: 0, y: 200, width: 50, height: 60 });
      expect(bands.right).toEqual({ x: 170, y: 200, width: 205, height: 60 });
    });

    it('keeps combat speaker TOP-LEFT by default and dodges to bottom-left only when target is in the top band', () => {
      const lowerBoardCard = { x: 100, y: 380, width: 90, height: 110 };
      const dockBoard = resolveDialogueDock('combat-top-left', lowerBoardCard, screen, insets);
      expect(dockBoard.avatarSide).toBe('left');
      expect(dockBoard.vertical).toBe('top');
      expect(dockBoard.dodged).toBe(false);

      const topBar = { x: 20, y: 44, width: 335, height: 32 };
      const dockTop = resolveDialogueDock('combat-top-left', topBar, screen, insets);
      expect(dockTop.avatarSide).toBe('left');
      expect(dockTop.vertical).toBe('bottom');
      expect(dockTop.dodged).toBe(true);
    });

    it('keeps menu speaker BOTTOM-RIGHT by default and dodges to top-right when target is near the bottom', () => {
      const topCard = { x: 20, y: 90, width: 335, height: 80 };
      const dockMenu = resolveDialogueDock('menu-bottom-right', topCard, screen, insets);
      expect(dockMenu.avatarSide).toBe('right');
      expect(dockMenu.vertical).toBe('bottom');
      expect(dockMenu.dodged).toBe(false);

      const bottomCta = { x: 20, y: 580, width: 335, height: 54 };
      const dockBottom = resolveDialogueDock('menu-bottom-right', bottomCta, screen, insets);
      expect(dockBottom.avatarSide).toBe('right');
      expect(dockBottom.vertical).toBe('top');
      expect(dockBottom.dodged).toBe(true);
    });

    it('places the pointing hand cleanly inside screen bounds', () => {
      const hole = { x: 120, y: 560, width: 140, height: 48 };
      const dock = resolveDialogueDock('menu-bottom-right', hole, screen, insets);
      const hand = resolveHandPlacement(hole, screen, dock);
      expect(hand.x).toBeGreaterThanOrEqual(8);
      expect(hand.x).toBeLessThanOrEqual(screen.width - 44);
      expect(hand.y).toBeGreaterThanOrEqual(8);
      expect(hand.y).toBeLessThanOrEqual(screen.height - 44);
    });
  });

  describe('Shared MMKV persistence', () => {
    it('tracks seen guides, supports disabling all guides, restores cleanly, and round-trips through saveShare', () => {
      expect(SpotlightStorage.hasSeen('combat_counter_bar')).toBe(false);
      SpotlightStorage.markSeen('combat_counter_bar');
      expect(SpotlightStorage.hasSeen('combat_counter_bar')).toBe(true);

      SpotlightStorage.setDisabled(true);
      expect(SpotlightStorage.isDisabled()).toBe(true);

      // Save backup code preserves Spotlight seenIds + disabledAll across restore
      const code = encodeFullSaveBackup(
        createNewSave(),
        createInitialSpireMeta(),
        null,
        SpotlightStorage.get()
      );
      const decoded = decodeFullSaveBackup(code);
      expect(decoded.ok).toBe(true);
      if (decoded.ok) {
        expect(decoded.spotlight?.seenIds).toContain('combat_counter_bar');
        expect(decoded.spotlight?.disabledAll).toBe(true);
      }

      SpotlightStorage.resetAll();
      expect(SpotlightStorage.hasSeen('combat_counter_bar')).toBe(false);
      expect(SpotlightStorage.isDisabled()).toBe(false);

      const imported = importFullSaveBackup(code);
      expect(imported.ok).toBe(true);
      expect(SpotlightStorage.hasSeen('combat_counter_bar')).toBe(true);
      expect(SpotlightStorage.isDisabled()).toBe(true);

      SpotlightStorage.resetAll();
      expect(SpotlightStorage.hasSeen('combat_counter_bar')).toBe(false);
      expect(SpotlightStorage.isDisabled()).toBe(false);
    });
  });

  describe('End-to-end provider, interactive tap-target, smart gating & exit-all', () => {
    const Harness: React.FC<{
      onReady: (ctx: SpotlightContextValue) => void;
      onCampPress?: () => void;
    }> = ({ onReady, onCampPress }) => {
      const ctx = useSpotlight();
      useEffect(() => {
        onReady(ctx);
      }, [ctx, onReady]);

      const parryRef = useSpotlightTarget('combat:parry-bar', {
        measure: async () => ({ x: 16, y: 260, width: 343, height: 26 }),
      });
      const campRef = useSpotlightTarget('map:camp-btn', {
        measure: async () => ({ x: 240, y: 580, width: 110, height: 52 }),
      });

      return (
        <View>
          <View ref={parryRef} testID="harness-parry" />
          <View ref={campRef}>
            <TouchableOpacity
              testID="harness-camp-btn"
              onPress={() => {
                ctx.notifyTargetActivated('map:camp-btn');
                onCampPress?.();
              }}
            >
              <Text>Camp</Text>
            </TouchableOpacity>
          </View>
          <SpotlightTarget id="unused:slot">
            <Text>Plain slot</Text>
          </SpotlightTarget>
          <SpotlightHelpButton tourId="combat_counter_bar" testID="harness-help-btn" />
        </View>
      );
    };

    it('runs a multi-step combat tour with speaker on the LEFT, marks seen, and blocks repeat auto-trigger', async () => {
      let api!: SpotlightContextValue;
      const utils = render(
        <SafeAreaProvider initialMetrics={SAFE_METRICS}>
          <SpotlightAppProvider initialSpeaker="Sly Fox">
            <Harness onReady={c => { api = c; }} />
          </SpotlightAppProvider>
        </SafeAreaProvider>
      );

      act(() => {
        expect(api.triggerTour('combat_counter_bar')).toBe(true);
      });

      await waitFor(() => {
        expect(utils.getByTestId('spotlight-overlay')).toBeTruthy();
      });

      expect(utils.getByTestId('spotlight-speaker-left')).toBeTruthy();
      expect(utils.getByText('Incoming Enemy Attack!')).toBeTruthy();

      // Advance to Step 2 (Perfect Parry)
      fireEvent.press(utils.getByTestId('spotlight-next'));
      await waitFor(() => {
        expect(utils.getByText(/Gold Zone = Perfect Parry/)).toBeTruthy();
      });

      // Finish tour
      fireEvent.press(utils.getByTestId('spotlight-next'));
      await waitFor(() => {
        expect(utils.queryByTestId('spotlight-overlay')).toBeNull();
      });

      expect(SpotlightStorage.hasSeen('combat_counter_bar')).toBe(true);

      // Should NOT auto-trigger again
      act(() => {
        expect(api.triggerTour('combat_counter_bar')).toBe(false);
      });

      // Manual ? Help button CAN replay anytime!
      fireEvent.press(utils.getByTestId('harness-help-btn'));
      await waitFor(() => {
        expect(utils.getByTestId('spotlight-overlay')).toBeTruthy();
      });
    });

    it('runs a calm pause menu tour with speaker on the RIGHT, no voice.hello prefix, and smart gating', async () => {
      let api!: SpotlightContextValue;
      const utils = render(
        <SafeAreaProvider initialMetrics={SAFE_METRICS}>
          <SpotlightAppProvider initialSpeaker="Corgi">
            <Harness onReady={c => { api = c; }} />
          </SpotlightAppProvider>
        </SafeAreaProvider>
      );

      // Smart gate `when: () => false` suppresses launch cleanly
      act(() => {
        expect(api.triggerTour('adv_camp_nudge', { when: () => false })).toBe(false);
      });

      act(() => {
        expect(api.triggerTour('adv_camp_nudge', { when: () => true })).toBe(true);
      });

      await waitFor(() => {
        expect(utils.getByTestId('spotlight-overlay')).toBeTruthy();
      });

      expect(utils.getByTestId('spotlight-speaker-right')).toBeTruthy();
      expect(utils.queryByTestId('spotlight-pointing-hand')).toBeNull();
      // Exact body text without auto-prepended voice.hello greeting
      expect(
        utils.getByText('You unlocked Coins and the Workshop! Visit Camp anytime to power up your Weapons and spend Coins.')
      ).toBeTruthy();

      fireEvent.press(utils.getByTestId('spotlight-next'));

      await waitFor(() => {
        expect(utils.queryByTestId('spotlight-overlay')).toBeNull();
      });
      expect(SpotlightStorage.hasSeen('adv_camp_nudge')).toBe(true);
    });

    it('enforces 280ms scrim-tap debounce while keeping explicit Next immediate', async () => {
      let now = 10_000;
      const nowSpy = jest.spyOn(Date, 'now').mockImplementation(() => now);
      try {
        let api!: SpotlightContextValue;
        const utils = render(
          <SafeAreaProvider initialMetrics={SAFE_METRICS}>
            <SpotlightAppProvider initialSpeaker="Sly Fox">
              <Harness onReady={c => { api = c; }} />
            </SpotlightAppProvider>
          </SafeAreaProvider>
        );

        act(() => {
          expect(api.triggerTour('combat_counter_bar')).toBe(true);
        });

        await waitFor(() => {
          expect(utils.getByTestId('spotlight-scrim')).toBeTruthy();
        });

        // Stray scrim tap 50ms after opening must NOT advance past Step 1
        now += 50;
        fireEvent.press(utils.getByTestId('spotlight-scrim'));
        expect(utils.getByText('Incoming Enemy Attack!')).toBeTruthy();

        // After >= 280ms, scrim tap advances cleanly to Step 2
        now += 300;
        fireEvent.press(utils.getByTestId('spotlight-scrim'));
        await waitFor(() => {
          expect(utils.getByText(/Gold Zone = Perfect Parry/)).toBeTruthy();
        });

        // Explicit Next button works immediately at 0ms elapsed
        fireEvent.press(utils.getByTestId('spotlight-next'));
        await waitFor(() => {
          expect(utils.queryByTestId('spotlight-overlay')).toBeNull();
        });
      } finally {
        nowSpy.mockRestore();
      }
    });

    it('never marks a tour seen when target measurement fails, scopes dismissTransient(tourId), stacks targets, and shields forced tours', async () => {
      const UnmeasurableHarness: React.FC<{
        onReady: (ctx: SpotlightContextValue) => void;
        mountSecondCamp?: boolean;
      }> = ({ onReady, mountSecondCamp = false }) => {
        const ctx = useSpotlight();
        useEffect(() => {
          onReady(ctx);
        }, [ctx, onReady]);

        const ghostRef = useSpotlightTarget('camp:tab-fighters', {
          measure: async () => null,
        });
        const parryRef = useSpotlightTarget('combat:parry-bar', {
          measure: async () => ({ x: 16, y: 260, width: 343, height: 26 }),
        });
        const campRefA = useSpotlightTarget('map:camp-btn', {
          measure: async () => ({ x: 240, y: 580, width: 110, height: 52 }),
        });
        const campRefB = useSpotlightTarget('map:camp-btn', {
          enabled: mountSecondCamp,
          measure: async () => ({ x: 120, y: 500, width: 110, height: 52 }),
        });

        return (
          <View>
            <View ref={ghostRef} />
            <View ref={parryRef} />
            <View ref={campRefA} />
            <View ref={campRefB} />
          </View>
        );
      };

      let api!: SpotlightContextValue;
      const utils = render(
        <SafeAreaProvider initialMetrics={SAFE_METRICS}>
          <SpotlightAppProvider>
            <UnmeasurableHarness onReady={c => { api = c; }} mountSecondCamp />
          </SpotlightAppProvider>
        </SafeAreaProvider>
      );

      // 1. Stack-based targetsRef: unmounting second duplicate target preserves the first
      expect(api.hasTarget('map:camp-btn')).toBe(true);
      utils.rerender(
        <SafeAreaProvider initialMetrics={SAFE_METRICS}>
          <SpotlightAppProvider>
            <UnmeasurableHarness onReady={c => { api = c; }} mountSecondCamp={false} />
          </SpotlightAppProvider>
        </SafeAreaProvider>
      );
      expect(api.hasTarget('map:camp-btn')).toBe(true);

      // 2. Failed measurement (never displayed) must NOT poison seenIds
      act(() => {
        expect(api.triggerTour('adv_camp_fighters')).toBe(true);
      });
      await waitFor(
        () => {
          expect(api.isActive).toBe(false);
        },
        { timeout: 2500 }
      );
      expect(SpotlightStorage.hasSeen('adv_camp_fighters')).toBe(false);

      // 3. Forced (? Help) tour cannot be preempted by a higher-priority auto tour
      act(() => {
        expect(api.triggerTour('adv_camp_nudge', { force: true })).toBe(true);
      });
      await waitFor(() => {
        expect(api.session?.tour.id).toBe('adv_camp_nudge');
      });
      act(() => {
        // combat_counter_bar has priority 98 > adv_camp_nudge priority 93, but forced wins!
        expect(api.triggerTour('combat_counter_bar')).toBe(false);
      });
      expect(api.session?.tour.id).toBe('adv_camp_nudge');

      // 4. dismissTransient(tourId) only dismisses when tourId matches (or omitted)
      act(() => {
        api.dismissTransient('combat_counter_bar');
      });
      expect(api.isActive).toBe(true);
      act(() => {
        api.dismissTransient('adv_camp_nudge');
      });
      expect(api.isActive).toBe(false);
      expect(SpotlightStorage.hasSeen('adv_camp_nudge')).toBe(false);
    });

    it('lets the player turn off tips via "Turn off tips" and blocks all future auto-guides', async () => {
      let api!: SpotlightContextValue;
      const utils = render(
        <SafeAreaProvider initialMetrics={SAFE_METRICS}>
          <SpotlightAppProvider>
            <Harness onReady={c => { api = c; }} />
          </SpotlightAppProvider>
        </SafeAreaProvider>
      );

      act(() => {
        expect(api.triggerTour('combat_counter_bar')).toBe(true);
      });

      await waitFor(() => {
        expect(utils.getByTestId('spotlight-exit-all')).toBeTruthy();
      });
      expect(utils.getByText('Turn off tips')).toBeTruthy();

      fireEvent.press(utils.getByTestId('spotlight-exit-all'));

      await waitFor(() => {
        expect(utils.queryByTestId('spotlight-overlay')).toBeNull();
      });

      expect(SpotlightStorage.isDisabled()).toBe(true);

      // Future auto-tours stay silent until re-enabled in Settings
      act(() => {
        expect(api.triggerTour('adv_camp_nudge')).toBe(false);
      });

      act(() => {
        api.resetAllGuides();
      });
      expect(SpotlightStorage.isDisabled()).toBe(false);
    });

    it('paces 1-1 after first match, unblocks Piñata after Marked, skips Evo spotlight after CutIn, excludes run.replacing, and fires ONLY combat_hazard_face_down on 1-4', async () => {
      const mockAnchors: Anchors = {
        ref: () => () => undefined,
        rootRef: () => undefined,
        rect: (name: string) => ({ x: 10, y: name.startsWith('slot:') ? 320 : 120, w: 80, h: 100 }),
        measure: jest.fn(),
        bump: jest.fn(),
        onBump: () => () => undefined,
      };
      const stageOriginRef = {
        current: {
          measureInWindow: (cb: (x: number, y: number, w: number, h: number) => void) => cb(0, 0, 375, 667),
        } as unknown as View,
      };

      const Probe: React.FC<{
        run: RunState;
        level: LevelDef;
        evolutionCutInActive?: boolean;
        onApi?: (c: SpotlightContextValue) => void;
      }> = ({ run, level, evolutionCutInActive = false, onApi }) => {
        const ctx = useSpotlight();
        useEffect(() => {
          onApi?.(ctx);
        }, [ctx, onApi]);
        const foeRef = useSpotlightTarget('combat:foe-bar', {
          measure: async () => ({ x: 20, y: 40, width: 320, height: 32 }),
        });
        useCombatSpotlights({
          run,
          level,
          anchors: mockAnchors,
          stageOriginRef,
          isCoop: false,
          practice: false,
          ended: false,
          opening: false,
          fxBusy: false,
          blockedByModal: false,
          evolutionCutInActive,
          showPassivesHud: false,
          showDamageHud: true,
        });
        return <View ref={foeRef} />;
      };

      const stripSpecials = (c: Card): Card => ({
        ...c,
        bonusMoney: undefined,
        bonusPoints: undefined,
        holo: undefined,
        isWild: undefined,
        bounty: undefined,
        marked: undefined,
        snare: undefined,
        isFaceDown: undefined,
        isDud: undefined,
        hasBomb: undefined,
        hasCountdown: undefined,
        health: undefined,
      });

      // 0. On 1-1 at matches === 0, combat_first_battle waits so players land their first glowing match immediately!
      const lvl11 = getLevel('1-1');
      const run11Base = createRun(lvl11, createNewSave(), { seed: 11 });
      const run11Zero: RunState = {
        ...run11Base,
        matches: 0,
        board: run11Base.board.map(stripSpecials),
      };
      let api!: SpotlightContextValue;
      const u11Zero = render(
        <SafeAreaProvider initialMetrics={SAFE_METRICS}>
          <SpotlightAppProvider>
            <Probe run={run11Zero} level={lvl11} onApi={c => { api = c; }} />
          </SpotlightAppProvider>
        </SafeAreaProvider>
      );
      await waitFor(() => {
        expect(api.isActive).toBe(false);
      });
      expect(SpotlightStorage.hasSeen('combat_first_battle')).toBe(false);

      // Once matches >= 1 on 1-1, combat_first_battle fires cleanly!
      u11Zero.rerender(
        <SafeAreaProvider initialMetrics={SAFE_METRICS}>
          <SpotlightAppProvider>
            <Probe run={{ ...run11Zero, matches: 1 }} level={lvl11} onApi={c => { api = c; }} />
          </SpotlightAppProvider>
        </SafeAreaProvider>
      );
      await waitFor(() => {
        expect(u11Zero.getByText('Knock Out the Foe!')).toBeTruthy();
      });
      u11Zero.unmount();

      // 1. On 1-1 after seeing combat_first_battle: even if a Gold card and lastSetIgnition are present, neither combat_gold_card nor combat_score_equation fires!
      SpotlightStorage.resetAll();
      SpotlightStorage.markSeen('combat_first_battle');
      const run11: RunState = {
        ...run11Base,
        matches: 1,
        board: run11Base.board.map((c, idx) => (idx === 0 ? { ...stripSpecials(c), bonusMoney: 3 } : stripSpecials(c))),
        lastSetIgnition: {
          id: 1,
          math: {
            cards: 6,
            collateral: {},
            flatBonus: 0,
            multiplier: 1,
            rainbow: false,
            extra: 0,
            hit: 6,
            diffTraits: 1,
            graceUsed: false,
            sinceLastMs: 1000,
            combo: 0,
          },
          lethal: false,
          isBossOrElite: false,
          foeName: 'Dozy Bunny',
        },
      };
      const u11 = render(
        <SafeAreaProvider initialMetrics={SAFE_METRICS}>
          <SpotlightAppProvider>
            <Probe run={run11} level={lvl11} onApi={c => { api = c; }} />
          </SpotlightAppProvider>
        </SafeAreaProvider>
      );
      await waitFor(() => {
        expect(api.isActive).toBe(false);
      });
      expect(SpotlightStorage.hasSeen('combat_gold_card')).toBe(false);
      expect(SpotlightStorage.hasSeen('combat_score_equation')).toBe(false);
      u11.unmount();

      // 2. Piñata spotlight still fires even when combat_marked_cards was already seen in another mode!
      SpotlightStorage.resetAll();
      SpotlightStorage.markSeen('combat_marked_cards');
      const lvl12 = getLevel('1-2');
      const run12Base = createRun(lvl12, createSaveBefore('1-2'), { seed: 12 });
      const run12Pinata: RunState = {
        ...run12Base,
        matches: 0,
        weapons: [],
        board: run12Base.board.map((c, idx) =>
          idx === 1 ? { ...stripSpecials(c), bounty: 3, health: 2 } : stripSpecials(c)
        ),
      };
      const uPinata = render(
        <SafeAreaProvider initialMetrics={SAFE_METRICS}>
          <SpotlightAppProvider>
            <Probe run={run12Pinata} level={lvl12} onApi={c => { api = c; }} />
          </SpotlightAppProvider>
        </SafeAreaProvider>
      );
      await waitFor(() => {
        expect(uPinata.getByText('Party Time: Crack the Piñata!')).toBeTruthy();
      });
      uPinata.unmount();

      // 3. On 1-4: a special bonus card inside `run.replacing` must NOT trigger `combat_gold_card`!
      SpotlightStorage.resetAll();
      SpotlightStorage.markSeen('combat_hearts_and_goals');
      SpotlightStorage.markSeen('combat_weapon_belt');
      SpotlightStorage.markSeen('combat_marked_cards');
      SpotlightStorage.markSeen('combat_score_equation');
      const lvl14 = getLevel('1-4');
      const run14Base = createRun(lvl14, createSaveBefore('1-4'), { seed: 14 });
      const cleanBoard14 = run14Base.board.map(stripSpecials);
      const replacingCardId = cleanBoard14[0].id;
      const run14Replacing: RunState = {
        ...run14Base,
        matches: 1,
        replacing: [replacingCardId],
        board: cleanBoard14.map((c, idx) => (idx === 0 ? { ...c, bonusMoney: 3 } : c)),
      };
      const uRep = render(
        <SafeAreaProvider initialMetrics={SAFE_METRICS}>
          <SpotlightAppProvider>
            <Probe run={run14Replacing} level={lvl14} onApi={c => { api = c; }} />
          </SpotlightAppProvider>
        </SafeAreaProvider>
      );
      await waitFor(() => {
        expect(api.isActive).toBe(false);
      });
      expect(SpotlightStorage.hasSeen('combat_gold_card')).toBe(false);
      uRep.unmount();

      // 4. On 1-4: an active enemy Face-Down card fires ONLY `combat_hazard_face_down`!
      const run14FaceDown: RunState = {
        ...run14Base,
        matches: 3,
        replacing: [],
        board: cleanBoard14.map((c, idx) => (idx === 2 ? { ...c, isFaceDown: true } : c)),
      };
      const uFd = render(
        <SafeAreaProvider initialMetrics={SAFE_METRICS}>
          <SpotlightAppProvider>
            <Probe run={run14FaceDown} level={lvl14} onApi={c => { api = c; }} />
          </SpotlightAppProvider>
        </SafeAreaProvider>
      );
      await waitFor(() => {
        expect(uFd.getByText('Face-Down Card!')).toBeTruthy();
      });
      expect(uFd.queryByText(/Bomb|Armor|Dud/i)).toBeNull();
      uFd.unmount();

      // 5. Evolution awakened skips redundant spotlight if EvolutionCutIn already played for that weapon!
      SpotlightStorage.resetAll();
      SpotlightStorage.markSeen('combat_hearts_and_goals');
      SpotlightStorage.markSeen('combat_weapon_belt');
      SpotlightStorage.markSeen('combat_marked_cards');
      SpotlightStorage.markSeen('combat_score_equation');
      const run14Evo: RunState = {
        ...run14Base,
        matches: 2,
        replacing: [],
        board: cleanBoard14,
        weaponEvolutions: [
          {
            weaponId: 'blast-powder',
            evoId: 'blast-powder:chain-fuse',
            phase: 'active',
            progress: 1,
            target: 1,
            almostReady: false,
            activeRemainingMs: 10_000,
            durationMs: 10_000,
            cooldownRemainingMs: 0,
            triggersCount: 1,
            permanent: false,
            ascensionTier: 0,
          },
        ],
      };
      const uEvo = render(
        <SafeAreaProvider initialMetrics={SAFE_METRICS}>
          <SpotlightAppProvider>
            <Probe run={run14Evo} level={lvl14} evolutionCutInActive onApi={c => { api = c; }} />
          </SpotlightAppProvider>
        </SafeAreaProvider>
      );
      // CutIn closes -> combat_evolution_ignited stays suppressed because the CutIn already announced it!
      uEvo.rerender(
        <SafeAreaProvider initialMetrics={SAFE_METRICS}>
          <SpotlightAppProvider>
            <Probe run={run14Evo} level={lvl14} evolutionCutInActive={false} onApi={c => { api = c; }} />
          </SpotlightAppProvider>
        </SafeAreaProvider>
      );
      await waitFor(() => {
        expect(api.isActive).toBe(false);
      });
      expect(SpotlightStorage.hasSeen('combat_evolution_ignited')).toBe(false);
      uEvo.unmount();

      // 6. On 1-2: combat_score_equation is deferred, and non-urgent HUD intros cap at <= 2 per fight!
      SpotlightStorage.resetAll();
      SpotlightStorage.markSeen('combat_pinata_card');
      SpotlightStorage.markSeen('combat_marked_cards');
      const run12Hud: RunState = {
        ...run12Base,
        matches: 1,
        hearts: 3,
        maxHearts: 3,
        features: new Set([...run12Base.features, 'gear', 'hints']),
        stats: { ...run12Base.stats, hints: 2 },
        board: run12Base.board.map((c, idx) =>
          idx === 0 ? { ...stripSpecials(c), bonusMoney: 3 } : stripSpecials(c)
        ),
        lastSetIgnition: run11.lastSetIgnition,
      };
      const HudProbe: React.FC<{ run: RunState; level: LevelDef; onApi?: (c: SpotlightContextValue) => void }> = ({
        run,
        level,
        onApi,
      }) => {
        const ctx = useSpotlight();
        useEffect(() => {
          onApi?.(ctx);
        }, [ctx, onApi]);
        const beltRef = useSpotlightTarget('combat:weapon-belt', {
          measure: async () => ({ x: 10, y: 160, width: 320, height: 48 }),
        });
        const scoreRef = useSpotlightTarget('combat:score-bar', {
          measure: async () => ({ x: 10, y: 120, width: 320, height: 28 }),
        });
        useCombatSpotlights({
          run,
          level,
          anchors: mockAnchors,
          stageOriginRef,
          isCoop: false,
          practice: false,
          ended: false,
          opening: false,
          fxBusy: false,
          blockedByModal: false,
          showPassivesHud: false,
          showDamageHud: true,
        });
        return (
          <View>
            <View ref={beltRef} />
            <View ref={scoreRef} />
          </View>
        );
      };

      const uHud = render(
        <SafeAreaProvider initialMetrics={SAFE_METRICS}>
          <SpotlightAppProvider>
            <HudProbe run={run12Hud} level={lvl12} onApi={c => { api = c; }} />
          </SpotlightAppProvider>
        </SafeAreaProvider>
      );
      // HUD intro #1: combat_hearts_and_goals
      await waitFor(() => {
        expect(api.session?.tour.id).toBe('combat_hearts_and_goals');
      });
      act(() => {
        api.skip();
      });

      // Next match -> HUD intro #2: combat_weapon_belt (not combat_score_equation!)
      uHud.rerender(
        <SafeAreaProvider initialMetrics={SAFE_METRICS}>
          <SpotlightAppProvider>
            <HudProbe run={{ ...run12Hud, matches: 2 }} level={lvl12} onApi={c => { api = c; }} />
          </SpotlightAppProvider>
        </SafeAreaProvider>
      );
      await waitFor(() => {
        expect(api.session?.tour.id).toBe('combat_weapon_belt');
      });
      act(() => {
        api.skip();
      });

      // Match 3 -> cap of 2 non-urgent HUD intros reached (neither gold nor hints nor score equation fires!)
      uHud.rerender(
        <SafeAreaProvider initialMetrics={SAFE_METRICS}>
          <SpotlightAppProvider>
            <HudProbe run={{ ...run12Hud, matches: 3 }} level={lvl12} onApi={c => { api = c; }} />
          </SpotlightAppProvider>
        </SafeAreaProvider>
      );
      await waitFor(() => {
        expect(api.isActive).toBe(false);
      });
      expect(SpotlightStorage.hasSeen('combat_score_equation')).toBe(false);
      expect(SpotlightStorage.hasSeen('combat_score_modal')).toBe(false);
      expect(SpotlightStorage.hasSeen('combat_gold_card')).toBe(false);
      expect(SpotlightStorage.hasSeen('combat_hints')).toBe(false);
      uHud.unmount();

      // 7. On 1-5 (when more weapons are equipped & canInspectScoreBar unlocks): combat_score_modal introduces the Damage Breakdown modal!
      SpotlightStorage.resetAll();
      SpotlightStorage.markSeen('combat_hearts_and_goals');
      SpotlightStorage.markSeen('combat_weapon_belt');
      SpotlightStorage.markSeen('combat_score_equation');
      const lvl15 = getLevel('1-5');
      const save15 = {
        ...createNewSave(),
        stars: { '1-1': 3, '1-2': 3, '1-3': 3, '1-4': 3 },
        charms: ['blast-powder', 'pinata', 'prismatic-ray', 'snowball'],
        unlockedWeapons: ['blast-powder', 'pinata', 'prismatic-ray', 'snowball'],
      };
      const run15Base = createRun(lvl15, save15, { seed: 7 });
      const run15: RunState = {
        ...run15Base,
        matches: 1,
        board: run15Base.board.map(stripSpecials),
        lastSetIgnition: run11.lastSetIgnition,
      };
      const ModalProbe: React.FC<{ onApi: (c: SpotlightContextValue) => void }> = ({ onApi }) => {
        const ctx = useSpotlight();
        useEffect(() => {
          onApi(ctx);
        }, [ctx, onApi]);
        const scoreRef = useSpotlightTarget('combat:score-bar', {
          measure: async () => ({ x: 10, y: 120, width: 320, height: 28 }),
        });
        useCombatSpotlights({
          run: run15,
          level: lvl15,
          anchors: mockAnchors,
          stageOriginRef,
          isCoop: false,
          practice: false,
          ended: false,
          opening: false,
          fxBusy: false,
          blockedByModal: false,
          showPassivesHud: false,
          showDamageHud: true,
          canInspectScoreBar: true,
        });
        return <View ref={scoreRef} />;
      };
      const uModal = render(
        <SafeAreaProvider initialMetrics={SAFE_METRICS}>
          <SpotlightAppProvider>
            <ModalProbe onApi={c => { api = c; }} />
          </SpotlightAppProvider>
        </SafeAreaProvider>
      );
      await waitFor(() => {
        expect(api.session?.tour.id).toBe('combat_score_modal');
      });
      uModal.unmount();

      // And combat_score_equation uses non-interactive `pause` (just tells new players what the bar does)
      const eqTour = SPOTLIGHT_CATALOG.find(t => t.id === 'combat_score_equation');
      expect(eqTour?.steps[0].interaction).toBe('pause');
      expect(eqTour?.steps[0].body).not.toMatch(/tap this damage bar/i);
    });

    it('useAutoSpotlight keeps its delay timer stable when speaker changes and scopes dismissTransient by tourId', async () => {
      jest.useFakeTimers();
      try {
        const AutoProbe: React.FC<{
          speaker: CharacterName;
          enabled: boolean;
          onApi: (c: SpotlightContextValue) => void;
        }> = ({ speaker, enabled, onApi }) => {
          const ctx = useSpotlight();
          useEffect(() => {
            onApi(ctx);
          }, [ctx, onApi]);
          const fightersRef = useSpotlightTarget('spire:setup-fighters', {
            measure: async () => ({ x: 16, y: 120, width: 340, height: 220 }),
          });
          const parryRef = useSpotlightTarget('combat:parry-bar', {
            measure: async () => ({ x: 16, y: 260, width: 340, height: 26 }),
          });
          useAutoSpotlight({
            tourId: 'spire_setup_intro',
            speaker,
            enabled,
            delayMs: 450,
            dismissWhenDisabled: true,
            dismissOnUnmount: true,
          });
          return (
            <View>
              <View ref={fightersRef} />
              <View ref={parryRef} />
            </View>
          );
        };

        let api!: SpotlightContextValue;
        const u = render(
          <SafeAreaProvider initialMetrics={SAFE_METRICS}>
            <SpotlightAppProvider>
              <AutoProbe speaker="Orange Tabby" enabled onApi={c => { api = c; }} />
            </SpotlightAppProvider>
          </SafeAreaProvider>
        );

        // Advance 300ms, then browse to another fighter (speaker changes!)
        act(() => {
          jest.advanceTimersByTime(300);
        });
        u.rerender(
          <SafeAreaProvider initialMetrics={SAFE_METRICS}>
            <SpotlightAppProvider>
              <AutoProbe speaker="Sly Fox" enabled onApi={c => { api = c; }} />
            </SpotlightAppProvider>
          </SafeAreaProvider>
        );

        // Only 160ms more (460ms total) fires the tour with the LATEST speaker without resetting the 450ms timer!
        act(() => {
          jest.advanceTimersByTime(160);
        });
        expect(api.isActive).toBe(true);
        expect(api.session?.tour.id).toBe('spire_setup_intro');
        expect(api.session?.speaker).toBe('Sly Fox');

        // Start a different tour, then disable AutoProbe — scoped dismissTransient must NOT close the unrelated tour!
        act(() => {
          api.skip();
          api.triggerTour('combat_counter_bar', { force: true });
        });
        u.rerender(
          <SafeAreaProvider initialMetrics={SAFE_METRICS}>
            <SpotlightAppProvider>
              <AutoProbe speaker="Sly Fox" enabled={false} onApi={c => { api = c; }} />
            </SpotlightAppProvider>
          </SafeAreaProvider>
        );
        expect(api.session?.tour.id).toBe('combat_counter_bar');
        u.unmount();
      } finally {
        jest.useRealTimers();
      }
    });

    it('measures thin bars like Pounce-Bloop combat:inactivity-bar on Web, fires once, and never loops on unmeasurable targets', async () => {
      const origOs = Platform.OS;
      const g = globalThis as Record<string, unknown>;
      const hadWindow = 'window' in g;
      const origWindow = g.window;
      (Platform as { OS: string }).OS = 'web';
      g.window = {
        innerWidth: 375,
        innerHeight: 667,
        addEventListener: jest.fn(),
        removeEventListener: jest.fn(),
        getComputedStyle: () => ({ overflow: 'visible', overflowX: 'visible', overflowY: 'visible' }),
      };

      try {
        // 1. Slim 4–6px unclipped progress bar (Pounce-Bloop idleTrack) MUST measure cleanly on Web
        const slimNode = {
          isConnected: true,
          getBoundingClientRect: () => ({ left: 24, top: 84, width: 220, height: 4 }),
        };
        const slimRect = await measureSpotlightEntry({
          id: 'combat:inactivity-bar',
          ref: { current: slimNode as unknown as View },
        });
        expect(slimRect).toEqual({ x: 24, y: 84, width: 220, height: 4 });

        // Still rejects a normal 40px button clipped down to a 4px sliver off-screen
        const clippedBtn = {
          isConnected: true,
          getBoundingClientRect: () => ({ left: 24, top: 663, width: 160, height: 40 }),
        };
        expect(
          await measureSpotlightEntry({
            id: 'map:camp-btn',
            ref: { current: clippedBtn as unknown as View },
          })
        ).toBeNull();

        // Still rejects collapsed 1px nodes
        const collapsedNode = {
          isConnected: true,
          getBoundingClientRect: () => ({ left: 24, top: 84, width: 220, height: 1 }),
        };
        expect(
          await measureSpotlightEntry({
            id: 'combat:inactivity-bar',
            ref: { current: collapsedNode as unknown as View },
          })
        ).toBeNull();

        // 2. Live Pounce-Bloop (1-5F) run: combat_inactivity_bar shows ONCE and stays seen even if dismissed transiently
        SpotlightStorage.markManySeen(['combat_counter_bar', 'combat_pinata_card', 'combat_marked_cards']);
        const lvl15F = getLevel('1-5F');
        const save15F = { ...createSaveBefore('1-6'), unlockedFighters: ['Orange Tabby' as const, 'Sly Fox' as const] };
        const run15F = createRun(lvl15F, save15F, { seed: 15 });
        const mockAnchors: Anchors = {
          ref: () => () => undefined,
          rootRef: () => undefined,
          rect: () => ({ x: 10, y: 120, w: 80, h: 100 }),
          measure: jest.fn(),
          bump: jest.fn(),
          onBump: () => () => undefined,
        };
        const stageOriginRef = {
          current: {
            getBoundingClientRect: () => ({ left: 0, top: 0, width: 375, height: 667 }),
          } as unknown as View,
        };

        const PounceProbe: React.FC<{ onApi: (c: SpotlightContextValue) => void }> = ({ onApi }) => {
          const ctx = useSpotlight();
          useEffect(() => {
            onApi(ctx);
          }, [ctx, onApi]);
          const idleRef = useSpotlightTarget('combat:inactivity-bar', {
            measure: async () => ({ x: 24, y: 84, width: 220, height: 6 }),
          });
          useCombatSpotlights({
            run: run15F,
            level: lvl15F,
            anchors: mockAnchors,
            stageOriginRef,
            isCoop: false,
            practice: false,
            ended: false,
            opening: false,
            fxBusy: false,
            blockedByModal: false,
            showPassivesHud: false,
            showInactivityBar: true,
          });
          return <View ref={idleRef} />;
        };

        let api!: SpotlightContextValue;
        const view = render(
          <SafeAreaProvider initialMetrics={SAFE_METRICS}>
            <SpotlightAppProvider>
              <PounceProbe onApi={c => { api = c; }} />
            </SpotlightAppProvider>
          </SafeAreaProvider>
        );
        try {
          await waitFor(() => {
            expect(view.getByText('Restless Foe — Keep Matching!')).toBeTruthy();
          });
          // Marked seen immediately upon becoming visible so navigating away or retrying never replays it
          expect(SpotlightStorage.hasSeen('combat_inactivity_bar')).toBe(true);

          // Even transient dismissal without tapping "Got it!" must never re-open it
          act(() => {
            api.dismissTransient('combat_inactivity_bar');
          });
          await waitFor(() => {
            expect(api.isActive).toBe(false);
          });
          act(() => {
            expect(api.triggerTour('combat_inactivity_bar')).toBe(false);
          });
          expect(api.isActive).toBe(false);
        } finally {
          view.unmount();
        }
      } finally {
        (Platform as { OS: string }).OS = origOs;
        if (hadWindow) g.window = origWindow;
        else delete g.window;
      }
    });

    it('circuit-breaks unmeasurable targets, prevents repeat after dismissTransient/preemption/same-tick trigger, and guards silent storage drop', async () => {
      let api!: SpotlightContextValue;
      const BrokenAndValidHarness: React.FC<{ onApi: (c: SpotlightContextValue) => void }> = ({ onApi }) => {
        const ctx = useSpotlight();
        useEffect(() => {
          onApi(ctx);
        }, [ctx, onApi]);
        const brokenRef = useSpotlightTarget('combat:inactivity-bar', {
          measure: async () => null,
        });
        const weaponRef = useSpotlightTarget('combat:weapon-belt', {
          measure: async () => ({ x: 16, y: 180, width: 280, height: 44 }),
        });
        const parryRef = useSpotlightTarget('combat:parry-bar', {
          measure: async () => ({ x: 16, y: 260, width: 343, height: 26 }),
        });
        return (
          <View>
            <View ref={brokenRef} />
            <View ref={weaponRef} />
            <View ref={parryRef} />
          </View>
        );
      };

      const view = render(
        <SafeAreaProvider initialMetrics={SAFE_METRICS}>
          <SpotlightAppProvider>
            <BrokenAndValidHarness onApi={c => { api = c; }} />
          </SpotlightAppProvider>
        </SafeAreaProvider>
      );

      // 1. Unmeasurable target tries once, fails cleanly without poisoning seenIds, then circuit-breaks!
      act(() => {
        expect(api.triggerTour('combat_inactivity_bar')).toBe(true);
      });
      await waitFor(
        () => {
          expect(api.isActive).toBe(false);
        },
        { timeout: 2500 }
      );
      expect(SpotlightStorage.hasSeen('combat_inactivity_bar')).toBe(false);
      act(() => {
        expect(api.triggerTour('combat_inactivity_bar')).toBe(false);
      });

      // Manual ? replay (force: true) still works even after an auto failure
      act(() => {
        expect(api.triggerTour('combat_inactivity_bar', { force: true })).toBe(true);
      });
      await waitFor(() => {
        expect(api.isActive).toBe(true);
      });
      act(() => {
        api.dismissTransient('combat_inactivity_bar');
      });

      // 2. Same-tick double triggerTour cannot launch twice
      act(() => {
        expect(api.triggerTour('combat_weapon_belt')).toBe(true);
        expect(api.triggerTour('combat_weapon_belt')).toBe(false);
      });
      await waitFor(() => {
        expect(api.session?.tour.id).toBe('combat_weapon_belt');
        expect(api.session?.measuring).toBe(false);
      });

      // 3. Preempting a visible lower-priority tour (85) with a higher-priority tour (98) keeps the first seen
      act(() => {
        expect(api.triggerTour('combat_counter_bar')).toBe(true);
      });
      await waitFor(() => {
        expect(api.session?.tour.id).toBe('combat_counter_bar');
        expect(api.session?.measuring).toBe(false);
      });
      expect(SpotlightStorage.hasSeen('combat_weapon_belt')).toBe(true);
      expect(SpotlightStorage.hasSeen('combat_counter_bar')).toBe(true);

      // Transient dismissal of combat_counter_bar still keeps it seen forever
      act(() => {
        api.dismissTransient();
      });
      expect(api.isActive).toBe(false);
      act(() => {
        expect(api.triggerTour('combat_weapon_belt')).toBe(false);
        expect(api.triggerTour('combat_counter_bar')).toBe(false);
      });

      // 4. Silent storage write drop (set succeeds without throwing, getString returns undefined) preserves seenIds in memory
      const origSet = storage.set;
      const origGet = storage.getString;
      try {
        storage.set = jest.fn();
        storage.getString = jest.fn(() => undefined);
        SpotlightStorage.markSeen('adv_bounty_board');
        expect(SpotlightStorage.hasSeen('adv_bounty_board')).toBe(true);
      } finally {
        storage.set = origSet;
        storage.getString = origGet;
        SpotlightStorage.resetAll();
      }

      view.unmount();
    });
  });
});
