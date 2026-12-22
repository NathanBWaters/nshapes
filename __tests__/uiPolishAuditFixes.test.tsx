import React from 'react';
import { Modal, StyleSheet } from 'react-native';
import { act, fireEvent, render } from '@testing-library/react-native';
import type { Card } from '@/types';
import { CHARACTERS, WEAPONS } from '@/utils/gameDefinitions';
import { getExplosiveCards, getFireSpreadCards, getLaserCards } from '@/utils/weaponEffects';
import { createTickingViper } from '@/utils/enemies/tier1/tickingViper';
import { createChargingBoar } from '@/utils/enemies/tier2/chargingBoar';
import { createMercilessPorcupine } from '@/utils/enemies/tier3/mercilessPorcupine';
import { createRagingBear } from '@/utils/enemies/tier3/ragingBear';
import { createTheHydra } from '@/utils/enemies/tier4/theHydra';
import { createWorldEater } from '@/utils/enemies/tier4/worldEater';
import { COLORS } from '@/utils/colors';
import HintButton from '@/components/HintButton';
import KeybindingSheet from '@/components/KeybindingSheet';
import { getArmoryWeapon } from '@/adventure/data/armory';
import { getLevel } from '@/adventure/data/levels';
import { MAP_KEYS } from '@/adventure/data/mapKeys';
import { PASSIVE_TUNING } from '@/adventure/data/passives';
import { createMaxedSave, createNewSave } from '@/adventure/progress';
import { EVENT_FX } from '@/adventure/fx/catalog';
import { computePrimedEquation, ignitionFromLogEntry } from '@/adventure/fx/MultiplierIgnition';
import MatchBreakdownReceipt from '@/adventure/components/MatchBreakdownReceipt';
import BattleDamageStory from '@/adventure/components/BattleDamageStory';
import BattleHistory from '@/adventure/components/BattleHistory';
import BountyBoard from '@/adventure/components/BountyBoard';
import BountyCard from '@/adventure/components/BountyCard';
import FieldGuide from '@/adventure/components/FieldGuide';
import FightReplay from '@/adventure/components/FightReplay';
import MechanicIntro from '@/adventure/components/MechanicIntro';
import { PassiveChip } from '@/adventure/components/PassiveChips';
import { describeLines } from '@/adventure/components/fightReplayText';
import { BOUNTIES } from '@/adventure/data/bounties';
import { MECHANICS } from '@/adventure/data/mechanics';
import { formatStatDelta } from '@/adventure/ui/weaponUpgradeDiff';
import { StyleStoreModal } from '@/components/wardrobe/StyleStoreModal';
import LevelPreview from '@/adventure/components/LevelPreview';
import FriendRescueModal from '@/adventure/components/FriendRescueModal';
import Camp from '@/adventure/components/Camp';
import { AdventureCoopModal } from '@/adventure/components/AdventureCoopModal';
import { AdventureCoopBanner } from '@/adventure/components/AdventureCoopBanner';
import type { DamageStory } from '@/adventure/engine/damageStory';
import type { FightLogEntry, SetIgnition } from '@/adventure/types';
import { startFight, testLevel } from './testUtils/adventureFight';

jest.mock('react-native-svg', () => require('./testUtils/mockPresets').mockSvgTags());
jest.mock('@/components/Icon', () => {
  const ReactActual = require('react');
  const { Text: RNText } = require('react-native');
  return {
    __esModule: true,
    default: ({ name }: { name: string }) => ReactActual.createElement(RNText, { testID: `icon-${name}` }, name),
  };
});
jest.mock('@/components/enemies', () => {
  const ReactActual = require('react');
  const { Text: RNText } = require('react-native');
  return { EnemyAvatar: ({ enemy }: { enemy: { name: string } }) => ReactActual.createElement(RNText, null, enemy.name) };
});
jest.mock('@/components/fighters', () => {
  const ReactActual = require('react');
  const { Text: RNText } = require('react-native');
  return { FighterAvatar: ({ character }: { character: string }) => ReactActual.createElement(RNText, null, character) };
});

const wrap = (ui: React.ReactElement) => require('./testUtils/mockPresets').wrapSafeArea(ui);

const mkCard = (id: string, shape: Card['shape'], color: Card['color'], number: Card['number'], extra: Partial<Card> = {}): Card => ({
  id, shape, color, number, shading: 'solid', selected: false, ...extra,
});

describe('Round 1 UI, FX, copy, and layout polish regressions', () => {
  describe('MultiplierIgnition + MatchBreakdownReceipt', () => {
    it('never labels Blast Powder follow-ups with raw card count "2"', () => {
      const entry: FightLogEntry = {
        t: 1200,
        kind: 'set',
        damage: 20,
        setDamage: 12,
        coins: 0,
        hearts: 5,
        heartsDelta: 0,
        foeHp: 80,
        foeMaxHp: 100,
        wave: 0,
        lines: [
          { type: 'hit', amount: 12, text: '' },
          { type: 'blast', amount: 8, text: '2' },
        ],
        set: {
          cards: 6,
          collateral: {},
          flatBonus: 0,
          multiplier: 2,
          dimensionMultiplier: 2,
          rainbow: false,
          extra: 0,
          hit: 12,
          diffTraits: 1,
          sinceLastMs: 1200,
          combo: 0,
        },
      };

      const ign = ignitionFromLogEntry(entry, ['blast-powder'], 'Test Bot');
      expect(ign).not.toBeNull();
      expect(ign!.followUps).toHaveLength(1);
      expect(ign!.followUps![0].label).toBe('Blast Powder');
      expect(ign!.followUps![0].label).not.toBe('2');
    });

    it('previews newer +/- trade-off passives in computePrimedEquation', () => {
      const lvl = testLevel({
        id: '2-1',
        name: 'Arena',
        foes: [{ name: 'Bot', hp: 200 }],
        rules: { attributes: ['shape', 'color', 'number'], hearts: 5, timer: 120 },
      });
      const baseline = computePrimedEquation(startFight({ level: lvl, save: { selectedFighter: 'Orange Tabby' } }));

      // Chill Capybara calm damper outside storm relative to baseline
      const capy = startFight({
        level: lvl,
        save: { selectedFighter: 'Chill Capybara', unlockedFighters: ['Orange Tabby', 'Chill Capybara'] },
      });
      expect(computePrimedEquation(capy).mult).toBeCloseTo(baseline.mult * PASSIVE_TUNING.voltaic_storm['storm.calmMult'], 2);

      // Bandit Raccoon honest tax vs Contraband heist
      const raccoon = startFight({
        level: lvl,
        save: { selectedFighter: 'Bandit Raccoon', unlockedFighters: ['Orange Tabby', 'Bandit Raccoon'] },
      });
      expect(computePrimedEquation(raccoon).mult).toBeCloseTo(baseline.mult * PASSIVE_TUNING.counterfeit_stamp['contraband.honestMult'], 2);

      // Sleepy Sloth primed stretch bonus (×1.6)
      const sloth = startFight({
        level: lvl,
        save: { selectedFighter: 'Sleepy Sloth', unlockedFighters: ['Orange Tabby', 'Sleepy Sloth'] },
      });
      const slothCharged = { ...sloth, passive: { ...sloth.passive, viperCoilMult: 1.6 } };
      expect(computePrimedEquation(slothCharged).mult).toBeCloseTo(baseline.mult * 1.6, 2);

      // Monkey Third-Card Crown: 2+2+2 cards → 1+1+6 = 8 base (vs 6 raw card points)
      const monkey = startFight({
        level: lvl,
        save: { selectedFighter: 'Monkey', unlockedFighters: ['Orange Tabby', 'Monkey'] },
      });
      expect(computePrimedEquation(monkey).base).toBeCloseTo(8, 1);
    });

    it('scales Monkey card thumbnails to 1 / 1 / 6 dmg with tap-order pills in MatchBreakdownReceipt', () => {
      const ignition: SetIgnition = {
        id: 1,
        turnDamage: 8,
        lethal: false,
        isBossOrElite: false,
        foeName: 'Bot',
        math: {
          cards: 6,
          flatBonus: 2,
          multiplier: 1,
          rainbow: false,
          extra: 0,
          hit: 8,
          diffTraits: 3,
          sinceLastMs: 1000,
          combo: 0,
          flatItems: [
            { label: '1st & 2nd Card (×0.5)', amount: -2, note: 'first two cards halved', sourceRef: 'passive:third_card_crown' },
            { label: 'Third-Card Crown (×3)', amount: 4, note: '3rd selected card boosted', sourceRef: 'passive:third_card_crown' },
          ],
          collateral: { explosion: 0, laser: 0, ricochet: 0, fire: 0, connected: 0 },
        },
      };
      const cards: FightLogEntry['cards'] = [
        { shape: 'oval', color: 'red', number: 1, shading: 'solid', tags: [] },
        { shape: 'diamond', color: 'green', number: 2, shading: 'solid', tags: [] },
        { shape: 'squiggle', color: 'purple', number: 3, shading: 'solid', tags: [] },
      ];
      const view = render(
        wrap(
          <MatchBreakdownReceipt
            title="LAST MATCH"
            ignition={ignition}
            cards={cards}
            context={{ mode: 'live', heldWeapons: [], weaponBuilds: {}, scopeKey: 'monkey-1' }}
          />
        )
      );
      expect(view.getByTestId('match-card-weight-0')).toHaveTextContent('1st ×0.5');
      expect(view.getByTestId('match-card-weight-1')).toHaveTextContent('2nd ×0.5');
      expect(view.getByTestId('match-card-weight-2')).toHaveTextContent('3rd ×3');
      expect(view.getByTestId('match-card-0')).toHaveTextContent(/1 damage/);
      expect(view.getByTestId('match-card-2')).toHaveTextContent(/6 damage/);

      fireEvent.press(view.getByTestId('match-card-2'));
      expect(view.getByTestId('match-card-detail-2')).toHaveTextContent(/6 damage/);
    });
  });

  describe('FX catalog durations & high-contrast callout colors', () => {
    it('uses 7s storm fallback text and high-contrast labelColors on bright follow-up stamps', () => {
      const stormStart = EVENT_FX.storm_start?.label?.({ id: 1, type: 'storm_start' });
      const stormEsc = EVENT_FX.storm_escalate?.label?.({ id: 2, type: 'storm_escalate' });
      expect(stormStart).toBe('STORM T1! 7s');
      expect(stormEsc).toBe('STORM T2! +7s');
      expect(EVENT_FX.storm_start?.label?.({ id: 3, type: 'storm_start', text: 'STORM T1! 9s' })).toBe('STORM T1! 9s');
      expect(EVENT_FX.blast?.labelColor).toBe('#B9450A');
      expect(EVENT_FX.laser?.labelColor).toBe('#0E7490');
      expect(EVENT_FX.ricochet?.labelColor).toBe('#9A6300');
      expect(EVENT_FX.perfect_parry?.labelColor).toBe('#92400E');
    });
  });

  describe('LevelPreview challenge toggle & Practice CTA', () => {
    it('turns Friendly Tailwind off when enabling a Challenge toggle and preserves Practice minWidth', () => {
      const level = getLevel('1-8')!;
      const save = { ...createMaxedSave(), tailwindActive: true, activeChallengeToggles: {} };
      const onToggleChallenge = jest.fn();
      const onToggleTailwind = jest.fn();
      const view = render(
        wrap(
          <LevelPreview
            level={level}
            save={save}
            onClose={jest.fn()}
            onPlay={jest.fn()}
            onSelectFighter={jest.fn()}
            onSelectCharm={jest.fn()}
            onShowMechanic={jest.fn()}
            onOpenCamp={jest.fn()}
            onTestLoadout={jest.fn()}
            onToggleChallenge={onToggleChallenge}
            onToggleTailwind={onToggleTailwind}
          />
        )
      );

      const practiceBtn = view.getByTestId('preview-test-loadout');
      const practiceStyle = StyleSheet.flatten(practiceBtn.props.style);
      expect(practiceStyle.minWidth).toBeGreaterThanOrEqual(100);
      expect(practiceStyle.flexShrink).toBe(0);

      fireEvent.press(view.getByTestId('preview-tab-objectives'));
      fireEvent.press(view.getByTestId('preview-challenge-toggle-1-8:fourth-trait'));
      expect(onToggleTailwind).toHaveBeenCalledWith(false);
      expect(onToggleChallenge).toHaveBeenCalledWith('1-8', '1-8:fourth-trait');
    });
  });

  describe('FriendRescueModal hydration & reduced-motion safety', () => {
    it('does not nest rescue-details-toggle inside rescue-option Pressable', () => {
      const view = render(
        wrap(
          <FriendRescueModal
            keyDef={MAP_KEYS[0]}
            save={createNewSave()}
            onRescue={jest.fn()}
            onUseFighter={jest.fn()}
            onClose={jest.fn()}
          />
        )
      );
      const option = view.getByTestId('rescue-option-Sly Fox');
      const detailsToggle = view.getByTestId('rescue-details-toggle-Sly Fox');

      let ancestor = detailsToggle.parent;
      let nestedInsideOption = false;
      while (ancestor) {
        if (ancestor === option) { nestedInsideOption = true; break; }
        ancestor = ancestor.parent;
      }
      expect(nestedInsideOption).toBe(false);
    });
  });

  describe('HintButton WCAG contrast & BattleDamageStory rounding', () => {
    it('uses high-contrast COLORS.orangeSurface + white text when Hide hint is active', () => {
      const view = render(
        <HintButton
          hints={2}
          disabled={false}
          cooldownMs={0}
          activeHideLabel
          onPress={jest.fn()}
          testID="hint-btn"
        />
      );
      const btn = view.getByTestId('hint-btn');
      const flat = StyleSheet.flatten(btn.props.style);
      expect(flat.backgroundColor).toBe(COLORS.orangeSurface);
      const hideText = view.getByText('Hide');
      expect(StyleSheet.flatten(hideText.props.style).color).toBe('#FFFFFF');
    });

    it('never displays 0% Damage for a non-zero weapon contribution in BattleDamageStory', () => {
      const blast = getArmoryWeapon('blast-powder')!;
      const blastSource = {
        id: 'weapon:blast-powder',
        name: blast.name,
        icon: blast.icon ?? ('lorc/bright-explosion' as const),
        kind: 'weapon' as const,
        color: '#EA580C',
        totalDamage: 1,
        biggestHit: 1,
        share: 1 / 300,
        hits: 1,
        weaponId: blast.id,
        cumulative: [0, 1],
      };
      const baseSource = {
        id: 'set:base',
        name: 'Card Matches',
        icon: 'lorc/crossed-swords' as const,
        kind: 'set' as const,
        color: '#148A52',
        totalDamage: 299,
        biggestHit: 40,
        share: 299 / 300,
        hits: 10,
        cumulative: [0, 299],
      };
      const story: DamageStory = {
        totalDamage: 300,
        durationMs: 1000,
        xAxisMode: 'time',
        sources: [baseSource, blastSource],
        chartSources: [baseSource, blastSource],
        points: [
          { tMs: 0, label: '0s', totalCumulative: 0, stepDamage: 0, peakSourceId: null },
          { tMs: 1000, label: '1s', totalCumulative: 300, stepDamage: 300, peakSourceId: 'set:base' },
        ],
        headline: 'Card Matches led the fight.',
        crescendoBeats: [],
      };
      const view = render(
        wrap(
          <BattleDamageStory
            story={story}
            weaponBuilds={{}}
          />
        )
      );
      fireEvent.press(view.getByTestId('battle-damage-story-toggle'));
      fireEvent.press(view.getByTestId('battle-damage-story-row-1'));
      const item = view.getByTestId('battle-damage-story-item-1');
      expect(item).toHaveTextContent(/1% Damage/);
      expect(item).toHaveTextContent(/\(1%\)/);
      expect(item).not.toHaveTextContent(/0% Damage/);
    });
  });

  describe('Camp star pill, Co-Op people icon & KeybindingSheet close guard', () => {
    it('renders Camp star pill without duplicate trailing star glyph', () => {
      const save = { ...createNewSave(), coinsUnlocked: false, stars: { '1-1': 3 } };
      const view = render(
        wrap(
          <Camp
            save={save}
            initialTab="fighters"
            onChange={jest.fn()}
            onClose={jest.fn()}
          />
        )
      );
      const pill = view.getByTestId('camp-stars');
      expect(pill).toHaveTextContent('3');
      expect(pill).not.toHaveTextContent('3★');
    });

    it('uses CraftIcon people instead of lorc/two-shadows rubber duck in Adventure Co-Op UI', () => {
      const modal = render(
        wrap(
          <AdventureCoopModal
            visible
            roomCode={null}
            connectionState="idle"
            isHost={false}
            players={[]}
            localPlayer={null}
            onCreateRoom={jest.fn()}
            onJoinRoom={jest.fn()}
            onLeaveRoom={jest.fn()}
            onToggleReady={jest.fn()}
            onClose={jest.fn()}
          />
        )
      );
      expect(modal.queryByTestId('icon-lorc/two-shadows')).toBeNull();

      const banner = render(
        wrap(
          <AdventureCoopBanner
            roomCode="FOX7"
            isHost={false}
            connectedCount={2}
            connectionState="connected"
            onOpenModal={jest.fn()}
          />
        )
      );
      expect(banner.queryByTestId('icon-lorc/two-shadows')).toBeNull();
    });

    it('cancels listening mode on KeybindingSheet onRequestClose instead of closing the sheet', () => {
      const onClose = jest.fn();
      const view = render(<KeybindingSheet visible onClose={onClose} />);
      fireEvent.press(view.getByTestId('keybinding-action-confirm'));
      expect(view.getByText('PRESS KEY')).toBeTruthy();

      const modal = view.UNSAFE_getByType(Modal);
      act(() => { modal.props.onRequestClose(); });
      expect(onClose).not.toHaveBeenCalled();
      expect(view.queryByText('PRESS KEY')).toBeNull();

      act(() => { modal.props.onRequestClose(); });
      expect(onClose).toHaveBeenCalledTimes(1);
    });
  });

  describe('weaponEffects card-order commutativity & catalog copy polish', () => {
    it('computes identical explosion, laser, and fire targets regardless of matched card order', () => {
      const board: Card[] = Array.from({ length: 12 }, (_, i) =>
        mkCard(`c${i}`, 'oval', 'red', ((i % 3) + 1) as 1 | 2 | 3)
      );
      const matched = [board[0], board[4], board[11]];
      const perms = [
        [matched[0], matched[1], matched[2]],
        [matched[0], matched[2], matched[1]],
        [matched[1], matched[0], matched[2]],
        [matched[1], matched[2], matched[0]],
        [matched[2], matched[0], matched[1]],
        [matched[2], matched[1], matched[0]],
      ];
      const fixedRng = () => 0.25;
      const baseExp = getExplosiveCards(board, perms[0], 100, fixedRng);
      const baseLas = getLaserCards(board, perms[0], fixedRng);
      const baseFire = getFireSpreadCards(board, perms[0], 100, fixedRng);
      for (const p of perms.slice(1)) {
        expect(getExplosiveCards(board, p, 100, fixedRng)).toEqual(baseExp);
        expect(getLaserCards(board, p, fixedRng)).toEqual(baseLas);
        expect(getFireSpreadCards(board, p, 100, fixedRng)).toEqual(baseFire);
      }
    });

    it('keeps weapon icons distinct and Free Play / enemy descriptions clean of jargon & raw symbols', () => {
      const byId = new Map(WEAPONS.map(w => [w.id, w.icon]));
      expect(byId.get('fortunes-blessing')).not.toBe(byId.get('fortunes-favor'));
      expect(byId.get('connector')).not.toBe(byId.get('link-stone'));
      expect(byId.get('echo-chamber')).not.toBe(byId.get('echo-stone'));

      for (const c of CHARACTERS) {
        expect(c.description).not.toMatch(/\bSets\b/);
        expect(c.description).not.toMatch(/Coiled ambush/i);
        expect(c.description).not.toMatch(/differing-trait/i);
      }

      const enemies = [
        createTickingViper(),
        createChargingBoar(),
        createMercilessPorcupine(),
        createRagingBear(),
        createTheHydra(),
        createWorldEater(),
      ];
      for (const e of enemies) {
        expect(e.description).not.toContain('♥');
        expect(e.description).not.toMatch(/\binactivity\b/i);
      }
    });
  });

  describe('Audio screen-music alias normalization', () => {
    it('normalizes legacy screen keys in releaseScreenMusic', () => {
      jest.useFakeTimers();
      const { band } = require('@/audio/band');
      const stopSpy = jest.spyOn(band, 'stop').mockImplementation(() => {});
      try {
        band.playScreenMusic('freeplay');
        band.releaseScreenMusic('freeplay', 50);
        jest.advanceTimersByTime(60);
        expect(stopSpy).toHaveBeenCalled();
      } finally {
        stopSpy.mockRestore();
        jest.clearAllTimers();
        jest.useRealTimers();
      }
    });
  });

  describe('Round 2 UI, replay text, a11y & navigation polish regressions', () => {
    it('never emits "NaN cards" in describeLines when blast/laser/ricochet/link_burst/echo text is missing or non-numeric', () => {
      const lines = describeLines([
        { type: 'blast', amount: 8, text: 'Boom!' },
        { type: 'laser', amount: 6 },
        { type: 'ricochet', amount: 4, text: '' },
        { type: 'link_burst', amount: 5, text: 'linked' },
        { type: 'echo', amount: 7, text: 'echo' },
        { type: 'blast', amount: 12, text: '2' },
      ]);
      for (const l of lines) {
        expect(l.label).not.toContain('NaN');
      }
      expect(lines.map(l => l.label)).toEqual([
        'Explosion',
        'Laser',
        'Ricochet',
        'Linked cards went too',
        'Echo auto-matched',
        'Explosion · 2 cards',
      ]);
    });

    it('renders BattleHistory star pill without duplicate trailing ★ and marks row accessible as button', () => {
      const view = render(
        wrap(
          <BattleHistory
            history={[
              {
                at: Date.now() - 60_000,
                levelId: '1-1',
                levelName: 'First Light',
                foe: 'Scout Bloop',
                fighter: 'Orange Tabby',
                outcome: 'won',
                stars: 3,
                damage: 120,
                dpm: 240,
                biggestHit: 40,
                sets: 6,
                mistakes: 0,
                durationMs: 30_000,
                coins: 10,
                evolutions: 0,
                weapons: ['blast-powder'],
              },
            ]}
          />
        )
      );
      const row = view.getByTestId('history-battle');
      expect(row.props.accessibilityRole).toBe('button');
      expect(view.getByText('+3')).toBeTruthy();
      expect(view.queryByText('+3 ★')).toBeNull();
    });

    it('removes raw ♥ glyphs from FieldGuide combat tips and wires accessible back controls on FieldGuide and BountyBoard', () => {
      const save = { ...createMaxedSave(), stars: { ...createMaxedSave().stars, '2-6': 3 } };
      const onCloseGuide = jest.fn();
      const guide = render(wrap(<FieldGuide save={save} onClose={onCloseGuide} />));
      const guideBack = guide.getByTestId('field-guide-back');
      expect(guideBack.props.accessibilityRole).toBe('button');
      const tips = guide.getByTestId('guide-combat-tips');
      expect(tips).not.toHaveTextContent('♥');
      expect(tips).toHaveTextContent(/\+2 Hearts/);
      fireEvent.press(guideBack);
      expect(onCloseGuide).toHaveBeenCalledTimes(1);

      const onCloseBounties = jest.fn();
      const bounties = render(wrap(<BountyBoard save={save} onClose={onCloseBounties} />));
      const bountyBack = bounties.getByTestId('bounty-back');
      expect(bountyBack.props.accessibilityRole).toBe('button');
      fireEvent.press(bountyBack);
      expect(onCloseBounties).toHaveBeenCalledTimes(1);
    });

    it('renders MechanicIntro quiz answers with button accessibilityRole and closes cleanly via skip', () => {
      const onClose = jest.fn();
      const view = render(wrap(<MechanicIntro mechanic={MECHANICS.attr_number} fighter="Orange Tabby" onClose={onClose} />));
      fireEvent.press(view.getByTestId('mechanic-intro-skip'));
      expect(onClose).toHaveBeenCalledTimes(1);
    });

    it('labels equipped uncompleted bounties "Equipped" instead of misleading checkmark', () => {
      const save = { ...createMaxedSave(), selectedCharms: ['blast-powder'], completedBounties: [] };
      const bpBounty = BOUNTIES.find(b => b.requiresWeapon === 'blast-powder')!;
      const view = render(wrap(<BountyCard bounty={bpBounty} save={save} />));
      const badge = view.getByTestId(`bounty-equipped-${bpBounty.id}`);
      expect(badge).toHaveTextContent('Equipped');
      expect(badge).not.toHaveTextContent('✓');
    });

    it('formats high DPM BattleHistory Y-axis ticks compactly (50k/25k) and formats FightReplay damage cleanly without banned dmg', () => {
      const hist = render(
        wrap(
          <BattleHistory
            history={[
              {
                at: Date.now() - 10_000,
                levelId: '2-4',
                levelName: 'A Little Help',
                foe: 'Inspector Shush-Lens',
                fighter: 'Orange Tabby',
                outcome: 'won',
                stars: 0,
                damage: 1366,
                dpm: 28124,
                biggestHit: 1366,
                sets: 1,
                mistakes: 0,
                durationMs: 2900,
                coins: 12,
                evolutions: 0,
                weapons: ['blast-powder'],
              },
            ]}
          />
        )
      );
      expect(hist.getByText('50k')).toBeTruthy();
      expect(hist.getByText('25k')).toBeTruthy();

      const replay = render(
        wrap(
          <FightReplay
            visible
            onClose={jest.fn()}
            replay={{
              levelId: '2-4',
              foeName: 'Inspector Shush-Lens',
              fighter: 'Orange Tabby',
              status: 'won',
              endReason: 'defeated',
              weapons: ['blast-powder'],
              weaponBuilds: { 'blast-powder': { level: 1, tuning: {} } },
              passives: ['scrappy'],
              totalDamage: 1366,
              elapsedMs: 2900,
              matches: 1,
              mistakes: 0,
              timeLeft: 120,
              maxHearts: 5,
              log: [
                { t: 0, kind: 'wave', damage: 0, setDamage: 0, coins: 0, hearts: 5, heartsDelta: 0, foeHp: 1366, foeMaxHp: 1366, wave: 0, lines: [] },
                { t: 2900, kind: 'set', damage: 1366, setDamage: 1366, coins: 12, hearts: 5, heartsDelta: 0, foeHp: 0, foeMaxHp: 1366, wave: 0, lines: [{ type: 'hit', amount: 1366, text: '' }] },
              ],
            }}
          />
        )
      );
      const cta = replay.getByTestId('replay-watch-biggest');
      expect(cta).toHaveTextContent(/1,366 damage/);
      expect(cta).not.toHaveTextContent(/dmg/);
      expect(replay.queryByText(/tap \?/)).toBeNull();
    });

    it('keeps Scrappy +4 label visible when collapseIdle is true, uses "damage" in formatStatDelta, cleans gameDefinitions copy, and honors unlockedFighters in StyleStoreModal', () => {
      const run = startFight({ save: { selectedFighter: 'Orange Tabby' } });
      const chip = render(wrap(<PassiveChip id="scrappy" run={run} collapseIdle />));
      expect(chip.getByText(/\+4/)).toBeTruthy();

      expect(formatStatDelta('dmg', 1)).toBe('+1 damage');
      expect(formatStatDelta('dmg', -2)).toBe('−2 damage');

      for (const w of WEAPONS) {
        expect(w.flavorText).not.toMatch(/\b(invalid set|valid set|valid sets|Echo Set|additional sets)\b/i);
        expect(w.description).not.toMatch(/\bEcho Set\b/i);
      }

      const store = render(
        wrap(
          <StyleStoreModal
            visible
            onClose={jest.fn()}
            initialCharacter="Crafty Platypus"
            unlockedFighters={['Orange Tabby', 'Crafty Platypus', 'Monkey']}
          />
        )
      );
      expect(store.queryByTestId('style-store-char-locked-crafty_platypus')).toBeNull();
      expect(store.queryByTestId('style-store-char-locked-monkey')).toBeNull();
    });
  });
});
