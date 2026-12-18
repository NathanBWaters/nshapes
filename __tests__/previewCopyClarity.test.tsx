import React from 'react';
import { fireEvent, render } from '@testing-library/react-native';
import { SNARE_ROTATION } from '@/components/Card';
import LevelPreview from '@/adventure/components/LevelPreview';
import WeaponExplainer from '@/adventure/components/WeaponExplainer';
import BountyBoard from '@/adventure/components/BountyBoard';
import BountyCard from '@/adventure/components/BountyCard';
import FieldGuide from '@/adventure/components/FieldGuide';
import { describeRewardUnlocks } from '@/adventure/components/rewards';
import { getLevel } from '@/adventure/data/levels';
import { LEVEL_CHALLENGES, describeModifierEffect } from '@/adventure/data/levelChallenges';
import { COSMETICS } from '@/rig/cosmetics';
import { cosmeticAssetKey } from '@/rig/cosmeticUnlocks';
import { getArmoryWeapon } from '@/adventure/data/armory';
import { evolutionsForWeapon } from '@/adventure/data/evolutions';
import { weaponSummary } from '@/adventure/data/weaponSummaries';
import { BOUNTIES } from '@/adventure/data/bounties';
import { PASSIVES } from '@/adventure/data/passives';
import { MECHANICS } from '@/adventure/data/mechanics';
import { clearRewardOf } from '@/adventure/data/rewards';
import { createMaxedSave, createNewSave, createSaveBefore, weaponBuilds } from '@/adventure/progress';
import type { AdventureCoopPreviewBarProps } from '@/adventure/components/AdventureCoopPreviewBar';
import type { AdventureSave } from '@/adventure/types';

const noop = () => {};
const wrap = (ui: React.ReactElement) => require('./testUtils/mockPresets').wrapSafeArea(ui);
const prevCbs = { onClose: noop, onPlay: noop, onSelectFighter: noop, onSelectCharm: noop, onShowMechanic: noop };

const collectText = (node: unknown, out: string[] = []): string[] => {
  if (typeof node === 'string' || typeof node === 'number') {
    out.push(String(node));
  } else if (Array.isArray(node)) {
    for (const child of node) collectText(child, out);
  } else if (node && typeof node === 'object') {
    const rec = node as { children?: unknown[] };
    if (Array.isArray(rec.children)) collectText(rec.children, out);
  }
  return out;
};

const makeCoopBar = (overrides: Partial<AdventureCoopPreviewBarProps> = {}): AdventureCoopPreviewBarProps => {
  const hostPlayer = {
    playerId: 'p1',
    role: 'host' as const,
    name: 'Host',
    fighter: 'Orange Tabby' as const,
    connected: true,
    ready: true,
    phaseReady: true,
    hearts: 3,
    maxHearts: 3,
    caged: false,
    spectatingFight: false,
    movesExhausted: false,
  };
  const guestPlayer = {
    playerId: 'p2',
    role: 'guest' as const,
    name: 'Guest',
    fighter: 'Sly Fox' as const,
    connected: true,
    ready: false,
    phaseReady: false,
    hearts: 3,
    maxHearts: 3,
    caged: false,
    spectatingFight: false,
    movesExhausted: false,
  };
  return {
    roomCode: 'ABCD',
    isHost: true,
    players: [hostPlayer, guestPlayer],
    localPlayer: hostPlayer,
    partySize: 2,
    hpMultiplier: 2,
    spectatingFight: false,
    canStartFight: true,
    allGuestsReady: true,
    readyCount: 2,
    connectedCount: 2,
    isPreviewPhase: true,
    onToggleReady: jest.fn(),
    onStartPartyFight: jest.fn(),
    onOpenPartyModal: jest.fn(),
    ...overrides,
  };
};

describe('Lane 5: Pre-Battle 4-Tab Briefing, Mystery Rewards, WeaponExplainer Diet & Plain Copy', () => {
  describe('1. 4-Tab LevelPreview & BriefVisualCard', () => {
    it('renders visual-first Brief tab with Trio graphic on 1-1, Weapon Belt graphic on 1-4 (even when revisited), and hides Weapon Belt tab until gear unlocks', () => {
      const save = createNewSave();
      const view = render(wrap(<LevelPreview level={getLevel('1-1')} save={save} {...prevCbs} />));

      expect(view.getByTestId('preview-tab-briefing')).toBeTruthy();
      expect(view.getByTestId('preview-tab-enemy')).toBeTruthy();
      expect(view.getByTestId('preview-tab-objectives')).toBeTruthy();
      expect(view.queryByTestId('preview-tab-loadout')).toBeNull();

      expect(view.getByTestId('preview-brief-pane')).toBeTruthy();
      expect(view.getByTestId('preview-brief-visual-card')).toBeTruthy();
      expect(view.getByTestId('brief-visual-trio-unique')).toBeTruthy();
      // Objectives stay cleanly out of the Brief tab.
      expect(view.queryByTestId('preview-main-objective')).toBeNull();
      expect(view.queryByTestId('preview-challenges')).toBeNull();

      fireEvent.press(view.getByTestId('preview-tab-objectives'));
      expect(view.getByTestId('preview-objectives-pane')).toBeTruthy();
      expect(view.getByTestId('preview-main-objective')).toBeTruthy();
      view.unmount();

      // Revisited 1-4 still renders its bespoke Gold Coin Cards brief (never generic Move fallback).
      const seen14Save: AdventureSave = { ...createSaveBefore('1-4'), seenMechanics: [...createSaveBefore('1-4').seenMechanics, 'charm'] };
      const view14 = render(wrap(<LevelPreview level={getLevel('1-4')} save={seen14Save} {...prevCbs} />));
      expect(view14.getByTestId('brief-visual-gold-card')).toBeTruthy();
      view14.unmount();
    });

    it('shows Hearts live 3×3 board on 1-2, Number on 1-5, Hints on 2-3, Bomb on 2-4, and Snare on 2-5', () => {
      const view12 = render(wrap(<LevelPreview level={getLevel('1-2')} save={createSaveBefore('1-2')} {...prevCbs} />));
      expect(view12.getByTestId('brief-visual-hearts')).toBeTruthy();
      expect(view12.getByTestId('preview-lesson-new-tag')).toBeTruthy();
      expect(view12.getByText('You have 3 hearts — wrong matches cost 1!')).toBeTruthy();
      view12.unmount();

      const view15 = render(wrap(<LevelPreview level={getLevel('1-5')} save={createSaveBefore('1-5')} {...prevCbs} />));
      expect(view15.getByTestId('brief-visual-trio-number')).toBeTruthy();
      view15.unmount();

      const view23 = render(wrap(<LevelPreview level={getLevel('2-3')} save={createSaveBefore('2-3')} {...prevCbs} />));
      expect(view23.getByTestId('brief-visual-hints')).toBeTruthy();
      expect(view23.getByTestId('brief-hint-btn-preview')).toBeTruthy();
      view23.unmount();

      const view24 = render(wrap(<LevelPreview level={getLevel('2-4')} save={createSaveBefore('2-4')} {...prevCbs} />));
      expect(view24.getByTestId('brief-visual-bomb')).toBeTruthy();
      expect(view24.getByTestId('game-board')).toBeTruthy();
      view24.unmount();

      const view25 = render(wrap(<LevelPreview level={getLevel('2-5')} save={createSaveBefore('2-5')} {...prevCbs} />));
      expect(view25.getByTestId('brief-visual-snare')).toBeTruthy();
      expect(view25.getByTestId('card-snare-badge')).toBeTruthy();
      expect(SNARE_ROTATION.right).toBe('90deg');
      view25.unmount();
    });

    it('renders single Start Fight / Ready footer button and Double/Triple Health copy in Co-Op', () => {
      const save = createSaveBefore('1-5');
      const hostCoop = makeCoopBar({ isHost: true, partySize: 2, hpMultiplier: 2, canStartFight: true });
      const hostView = render(wrap(<LevelPreview level={getLevel('1-5')} save={save} coopBar={hostCoop} {...prevCbs} />));

      const hostBtn = hostView.getByTestId('preview-play');
      expect(hostBtn.props.accessibilityLabel).toBe('Start Fight');
      expect(hostView.getByText('Start Fight')).toBeTruthy();
      expect(String(hostBtn.props.accessibilityLabel)).not.toMatch(/PARTY FIGHT|for Co-op/i);
      const headerText2p = collectText(hostView.getByTestId('preview-enemy-hp')).join(' ');
      expect(headerText2p).toContain('Double Health');
      expect(headerText2p).not.toMatch(/\b2×\s*HP\b/i);

      fireEvent.press(hostBtn);
      expect(hostCoop.onStartPartyFight).toHaveBeenCalledTimes(1);
      hostView.unmount();

      const guestUnready = makeCoopBar({
        isHost: false,
        partySize: 3,
        hpMultiplier: 3,
        localPlayer: {
          playerId: 'p2', role: 'guest', name: 'Guest', fighter: 'Sly Fox',
          connected: true, ready: false, phaseReady: false, hearts: 3, maxHearts: 3,
          caged: false, spectatingFight: false, movesExhausted: false,
        },
      });
      const guestView = render(wrap(<LevelPreview level={getLevel('1-5')} save={save} coopBar={guestUnready} {...prevCbs} />));
      expect(collectText(guestView.getByTestId('preview-enemy-hp')).join(' ')).toContain('Triple Health');
      expect(guestView.getByTestId('preview-play').props.accessibilityLabel).toBe('Ready');
      fireEvent.press(guestView.getByTestId('preview-play'));
      expect(guestUnready.onToggleReady).toHaveBeenCalledTimes(1);
      guestView.unmount();

      const guestReady = makeCoopBar({
        isHost: false,
        localPlayer: {
          playerId: 'p2', role: 'guest', name: 'Guest', fighter: 'Sly Fox',
          connected: true, ready: true, phaseReady: true, hearts: 3, maxHearts: 3,
          caged: false, spectatingFight: false, movesExhausted: false,
        },
      });
      const guestReadyView = render(wrap(<LevelPreview level={getLevel('1-5')} save={save} coopBar={guestReady} {...prevCbs} />));
      expect(guestReadyView.getByTestId('preview-play').props.accessibilityLabel).toBe('Ready ✓ · Waiting for Host');
      guestReadyView.unmount();
    });

    it('auto-expands ParryPreviewCard on Enemy tab when Counters have not been seen yet, including in Co-Op', () => {
      // Guest on fresh save joins a Co-Op room on 1-8 (first Parry stage) without having seen Counters yet.
      const save: AdventureSave = createNewSave();
      const coop = makeCoopBar({ isHost: false });
      const view = render(wrap(<LevelPreview level={getLevel('1-8')} save={save} coopBar={coop} {...prevCbs} />));
      fireEvent.press(view.getByTestId('preview-tab-enemy'));
      const parryCard = view.getByTestId('preview-parry');
      expect(parryCard.props.accessibilityState?.expanded).toBe(true);
      view.unmount();
    });
  });

  describe('2. Mystery Rewards (Hide Specific Rewards Until Earned)', () => {
    it('hides unclaimed reward names behind category-only mystery copy and reveals them once claimed', () => {
      const save = createNewSave();
      const [weaponEntry] = describeRewardUnlocks({ coins: 0, weapons: ['blast-powder'] }, save);
      expect(weaponEntry.secret).toBe('Mystery Weapon');
      expect(weaponEntry.secret).not.toMatch(/Blast Powder|level-up/i);

      // Even if the player already owns the weapon, unclaimed rewards must NOT leak `<Weapon> level-up`.
      const ownedSave: AdventureSave = { ...save, armory: ['blast-powder'] };
      const [ownedEntry] = describeRewardUnlocks({ coins: 0, weapons: ['blast-powder'] }, ownedSave);
      expect(ownedEntry.secret).toBe('Mystery Weapon');
      expect(ownedEntry.revealed).toBe('Blast Powder');

      const [bpEvo] = evolutionsForWeapon('blast-powder');
      const [evoEntry] = describeRewardUnlocks({ coins: 0, evolution: bpEvo.id }, save);
      expect(evoEntry.secret).toBe('Mystery Evolution');
      expect(evoEntry.revealed).toContain(bpEvo.name);

      const [fighterEntry] = describeRewardUnlocks({ coins: 0, character: 'Sly Fox' }, save);
      expect(fighterEntry.secret).toBe('Mystery Friend');
      expect(fighterEntry.revealed).toBe('Sly Fox');

      const [featureEntry] = describeRewardUnlocks({ coins: 0, unlockFeature: 'workshop' }, save);
      expect(featureEntry.secret).toBe('New Unlock');

      const hat = COSMETICS.find(c => c.slot === 'hat')!;
      const outfit = COSMETICS.find(c => c.slot === 'outfit')!;
      const [hatEntry] = describeRewardUnlocks({ coins: 0, cosmetics: [cosmeticAssetKey(hat.id)] }, save);
      expect(hatEntry.secret).toBe('Mystery Hat');
      expect(hatEntry.revealed).toContain(hat.name);
      const [outfitEntry] = describeRewardUnlocks({ coins: 0, cosmetics: [cosmeticAssetKey(outfit.id)] }, save);
      expect(outfitEntry.secret).toBe('Mystery Outfit');
      expect(outfitEntry.revealed).toContain(outfit.name);
    });

    it('masks unclaimed rewards on LevelPreview Objectives tab until cleared', () => {
      const lvl13 = getLevel('1-3');
      const reward = clearRewardOf(lvl13);
      const rewardWeaponId = reward.weapons?.[0];
      expect(rewardWeaponId).toBeTruthy();
      const weaponName = getArmoryWeapon(rewardWeaponId!)!.name;

      const unclaimedView = render(wrap(<LevelPreview level={lvl13} save={createSaveBefore('1-3')} {...prevCbs} />));
      fireEvent.press(unclaimedView.getByTestId('preview-tab-objectives'));
      const unclaimedText = collectText(unclaimedView.getByTestId('preview-objectives-pane')).join(' ');
      expect(unclaimedText).toContain('Mystery Weapon');
      expect(unclaimedText).not.toContain(weaponName);
      unclaimedView.unmount();

      const claimedView = render(wrap(<LevelPreview level={lvl13} save={createMaxedSave()} {...prevCbs} />));
      fireEvent.press(claimedView.getByTestId('preview-tab-objectives'));
      const claimedText = collectText(claimedView.getByTestId('preview-objectives-pane')).join(' ');
      expect(claimedText).toContain(weaponName);
      claimedView.unmount();
    });

    it('masks unclaimed bounty rewards and locked weapon spoilers in BountyCard, BountyBoard, and FieldGuide', () => {
      const save = createNewSave();
      const evoBounty = BOUNTIES.find(b => b.rewardEvolutionId)!;
      const evoCard = render(wrap(<BountyCard bounty={evoBounty} save={save} />));
      const evoCardText = collectText(evoCard.toJSON()).join(' ');
      expect(evoCardText).toContain('Mystery Evolution');
      evoCard.unmount();

      const board = render(wrap(<BountyBoard save={save} onClose={noop} onEquipWeapon={noop} onSwapWeapon={noop} />));
      fireEvent.press(board.getByTestId('bounty-hidden-toggle'));
      const hiddenText = collectText(board.getByTestId('bounty-hidden-footer')).join(' ');
      expect(hiddenText).toContain('Mystery Weapon');
      expect(hiddenText).toContain('Unlock by playing Adventure Mode');
      expect(hiddenText).not.toContain('Blast Powder');
      board.unmount();

      const [magnetEvo] = evolutionsForWeapon('magnet');
      const evoKnownSave: AdventureSave = {
        ...save,
        seenMechanics: [...save.seenMechanics, 'evolutions'],
        armory: ['magnet'],
        unlockedWeaponEvolutions: [magnetEvo.id],
      };
      const guide = render(wrap(<FieldGuide save={evoKnownSave} onClose={noop} />));
      fireEvent.press(guide.getByTestId('guide-tab-evolutions'));
      const guideText = collectText(guide.toJSON()).join(' ');
      expect(guideText).toContain('Mystery Weapon');
      expect(guideText).not.toContain('Blast Powder');
      guide.unmount();
    });
  });

  describe('3. Progressive Math Disclosure & Slim WeaponExplainer', () => {
    it('keeps closed WeaponExplainer slim and hides Synergy chips when player owns < 6 weapons', () => {
      const weapon = getArmoryWeapon('flint-spark')!;
      const [evoA] = evolutionsForWeapon('flint-spark');
      const earlySave: AdventureSave = { ...createNewSave(), armory: ['blast-powder', 'magnet', 'flint-spark'] };

      const closedEarly = render(
        <WeaponExplainer
          weapon={weapon}
          build={weaponBuilds(earlySave)['flint-spark']}
          evolutionMode="select"
          showEvolutionsWhenClosed
          unlockedEvolutionIds={[]}
          saveContext={earlySave}
        />
      );
      expect(closedEarly.getByTestId('weapon-explainer-what-flint-spark')).toBeTruthy();
      expect(closedEarly.queryByTestId('weapon-explainer-more-flint-spark')).toBeNull();
      expect(closedEarly.queryByTestId('weapon-explainer-synergy-flint-spark')).toBeNull();
      expect(closedEarly.queryByTestId('weapon-explainer-evo-selector-flint-spark')).toBeNull();
      expect(closedEarly.queryByTestId('weapon-explainer-evo-summary-flint-spark')).toBeNull();

      // Opening Details with < 6 owned weapons still keeps 30-Node Synergy chips hidden.
      fireEvent.press(closedEarly.getByTestId('weapon-explainer-toggle-flint-spark'));
      expect(closedEarly.getByTestId('weapon-explainer-more-flint-spark')).toBeTruthy();
      expect(closedEarly.queryByTestId('weapon-explainer-synergy-flint-spark')).toBeNull();
      closedEarly.unmount();

      // Once player owns >= 6 weapons, Synergy chips stay hidden when closed and appear inside Details.
      const veteranSave: AdventureSave = {
        ...createNewSave(),
        armory: ['blast-powder', 'magnet', 'flint-spark', 'life-vessel', 'mending-charm', 'iron-buckle'],
      };
      const veteranView = render(
        <WeaponExplainer
          weapon={weapon}
          build={weaponBuilds(veteranSave)['flint-spark']}
          evolutionMode="preview"
          equippedEvolutionId={evoA.id}
          unlockedEvolutionIds={[evoA.id]}
          saveContext={veteranSave}
        />
      );
      expect(veteranView.getByTestId('weapon-explainer-evo-summary-flint-spark')).toBeTruthy();
      expect(veteranView.queryByTestId('weapon-explainer-synergy-flint-spark')).toBeNull();
      fireEvent.press(veteranView.getByTestId('weapon-explainer-toggle-flint-spark'));
      expect(veteranView.getByTestId('weapon-explainer-synergy-flint-spark')).toBeTruthy();
      veteranView.unmount();
    });

    it('shows unlocked evolutions by default in the LevelPreview Weapon Belt with 1-sentence summaries and expandable Details toggles', () => {
      const [bpEvoA, bpEvoB] = evolutionsForWeapon('blast-powder');
      const onSelectEvolution = jest.fn();
      const save: AdventureSave = {
        ...createMaxedSave(),
        charms: ['blast-powder', 'flint-spark', 'mending-charm'],
        equippedEvolutions: { 'blast-powder': bpEvoA.id },
        unlockedWeaponEvolutions: [bpEvoA.id, bpEvoB.id],
      };

      const view = render(wrap(<LevelPreview level={getLevel('2-1')} save={save} onSelectEvolution={onSelectEvolution} {...prevCbs} />));
      fireEvent.press(view.getByTestId('preview-tab-loadout'));

      // Weapon summary is visible immediately (simple 1-sentence, zero math); exact description is behind Details
      const bp = getArmoryWeapon('blast-powder', weaponBuilds(save))!;
      expect(view.getByTestId('weapon-explainer-what-blast-powder').props.children).toBe(weaponSummary(bp));
      expect(view.queryByTestId('weapon-explainer-exact-desc-blast-powder')).toBeNull();

      // Evolutions are SHOWN BY DEFAULT in the Weapon Belt without needing to tap Details
      expect(view.getByTestId('weapon-explainer-evo-selector-blast-powder')).toBeTruthy();
      expect(view.getByTestId(`evo-summary-${bpEvoA.id}`).props.children).toBe(bpEvoA.summary);
      expect(view.getByTestId(`evo-summary-${bpEvoB.id}`).props.children).toBe(bpEvoB.summary);
      expect(view.queryByTestId(`evo-details-${bpEvoA.id}`)).toBeNull();

      // Expanding Details on an evolution reveals exact numbers + synergy tags without switching active evolution
      fireEvent.press(view.getByTestId(`evo-details-toggle-${bpEvoB.id}`));
      expect(onSelectEvolution).not.toHaveBeenCalled();
      expect(view.getByTestId(`evo-details-${bpEvoB.id}`)).toBeTruthy();

      // Tapping the evolution card itself equips it
      fireEvent.press(view.getByTestId(`evo-option-${bpEvoB.id}`));
      expect(onSelectEvolution).toHaveBeenCalledWith('blast-powder', bpEvoB.id);

      // Tapping Details on the weapon reveals the exact numeric description
      fireEvent.press(view.getByTestId('weapon-explainer-toggle-blast-powder'));
      expect(view.getByTestId('weapon-explainer-exact-desc-blast-powder').props.children).toBe(bp.description);
      view.unmount();
    });
  });

  describe('4. Plain-English Copy Pass (Zero "3× HP" / Backend Math on Surface)', () => {
    it('uses plain surface tags for challenge modifiers and exact numbers in detail mode', () => {
      expect(describeModifierEffect({ foeHpBonusPct: 0.25 }, false)).toEqual(['Tougher Foe']);
      expect(describeModifierEffect({ foeHpBonusPct: 0.25 }, false, true)).toEqual(['+25% Enemy Health']);
      expect(describeModifierEffect({ parrySpeedBonusPct: 0.2 }, false)).toEqual(['Faster Attacks']);
      expect(describeModifierEffect({ parrySpeedBonusPct: 0.2 }, false, true)).toEqual(['20% Faster Attacks']);
    });

    it('keeps level challenge descriptions, passives, and mechanics free of raw HP multiplier jargon', () => {
      for (const list of Object.values(LEVEL_CHALLENGES)) {
        for (const ch of list) {
          expect(ch.description).not.toMatch(/\b[23]×\s*HP\b/i);
          expect(ch.description).not.toMatch(/\+\d+%\s*(Foe\s*)?HP\b/i);
          expect(ch.description).not.toMatch(/\bTrio\b/);
        }
      }
      expect(PASSIVES.last_stand.text).toContain('Double Damage');
      expect(PASSIVES.third_card_crown.text).toContain('Triple Damage');
      expect(MECHANICS.hearts.tagline).toBe('You have 3 hearts — wrong matches cost 1!');
      expect(MECHANICS.fighter_prism.body.join(' ')).not.toMatch(/\+3\/×1\.12/);
    });
  });
});
