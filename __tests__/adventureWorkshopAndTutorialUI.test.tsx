/**
 * Camp (skill trees, Workshop, Armory charm slots), the level preview
 * loadout, the Field Guide's recipe and fighter pages, unlock reveals, and the
 * first-evolution lesson, rendered with the real components.
 */
import React from 'react';
import { render, fireEvent, act } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import Camp from '@/adventure/components/Camp';
import FieldGuide from '@/adventure/components/FieldGuide';
import LevelPreview from '@/adventure/components/LevelPreview';
import UnlockReveal from '@/adventure/components/UnlockReveal';
import AdventureMode from '@/adventure/AdventureMode';
import { createNewSave, equippedCharms, toggleCharm } from '@/adventure/progress';
import { LEVELS, MAIN_LEVELS, mainIndexOf } from '@/adventure/data/levels';
import {
  WEAPON_EVOLUTIONS,
  evolutionConditionText,
  evolutionsForWeapon,
  getWeaponEvolution,
} from '@/adventure/data/evolutions';
import { getPassive } from '@/adventure/data/passives';
import { getFighter } from '@/adventure/data/fighters';
import { skillTreeOf } from '@/adventure/data/skillTrees';
import { starRewards } from '@/adventure/data/rewards';
import { UPGRADES, getUpgrade } from '@/adventure/data/upgrades';
import type { AdventureSave } from '@/adventure/types';

jest.mock('react-native-svg', () => ({
  __esModule: true,
  default: 'Svg',
  Svg: 'Svg',
  Circle: 'Circle',
  Ellipse: 'Ellipse',
  G: 'G',
  Text: 'Text',
  TSpan: 'TSpan',
  TextPath: 'TextPath',
  Path: 'Path',
  Polygon: 'Polygon',
  Polyline: 'Polyline',
  Line: 'Line',
  Rect: 'Rect',
  Defs: 'Defs',
  LinearGradient: 'LinearGradient',
  RadialGradient: 'RadialGradient',
  Stop: 'Stop',
  ClipPath: 'ClipPath',
}));

jest.mock('@/utils/storage', () => ({
  storage: { getString: jest.fn(() => undefined), set: jest.fn() },
}));

jest.mock('@/audio', () => {
  // The band is silent here: every call on it is a no-op, and it is never "in a fight"
  const band = new Proxy({}, { get: (_t, key) => (key === 'inFight' ? false : () => undefined) });
  return { sfx: jest.fn(), music: band, band, setMusicEnabled: jest.fn(), setSfxOverride: jest.fn() };
});

jest.mock('@/components/Icon', () => {
  const { View: RNView, Text: RNText } = require('react-native');
  return function MockIcon({ name }: { name: string }) {
    return (
      <RNView testID={`fallback-icon-${name}`}>
        <RNText>{name}</RNText>
      </RNView>
    );
  };
});

const SAFE_AREA_METRICS = {
  frame: { x: 0, y: 0, width: 390, height: 844 },
  insets: { top: 0, left: 0, right: 0, bottom: 0 },
};

const wrap = (node: React.ReactElement) => <SafeAreaProvider initialMetrics={SAFE_AREA_METRICS}>{node}</SafeAreaProvider>;

const CAMPAIGN_WEAPONS = [...new Set(LEVELS.flatMap(l => starRewards(l).flatMap(r => r.weapons ?? [])))];

/** A save with this many stars earned on the first main levels. */
const starred = (total: number): Record<string, number> => {
  const stars: Record<string, number> = {};
  let left = total;
  for (const l of MAIN_LEVELS) {
    if (left <= 0) break;
    stars[l.id] = Math.min(3, left);
    left -= stars[l.id];
  }
  return stars;
};

/** Renders Camp and keeps feeding it the latest save, like AdventureMode does. */
const renderCamp = (initial: AdventureSave, tab: React.ComponentProps<typeof Camp>['initialTab']) => {
  let save = initial;
  const utils = render(wrap(<Camp save={save} initialTab={tab} onChange={next => { save = next; }} onClose={() => {}} />));
  const sync = () => utils.rerender(wrap(<Camp save={save} initialTab={tab} onChange={next => { save = next; }} onClose={() => {}} />));
  // A function, not a getter: object spread would copy a getter's value once
  return { ...utils, current: () => save, sync };
};

describe('Camp', () => {
  it('Fighters tab shows both passives; the skill tree buys linked nodes from its own star pool and refunds them', () => {
    const fighter = 'Orange Tabby';
    const def = getFighter(fighter);
    const camp = renderCamp({ ...createNewSave(), coinsUnlocked: true, stars: starred(4) }, 'fighters');

    for (const id of def.passives) {
      expect(camp.getByTestId(`camp-passive-${id}`)).toBeTruthy();
      expect(camp.getByText(getPassive(id).name)).toBeTruthy();
    }
    expect(camp.getByTestId('camp-stars')).toHaveTextContent(/4/);

    fireEvent.press(camp.getByTestId(`camp-open-tree-${fighter}`));
    expect(camp.getByTestId(`skill-tree-${fighter}`)).toBeTruthy();
    // Both passives and every node are on the map and readable, even the locked ones
    for (const id of def.passives) {
      expect(camp.getByTestId(`skill-passive-${id}`)).toBeTruthy();
      expect(camp.getByTestId(`skill-root-${id}`)).toBeTruthy();
    }
    const nodes = skillTreeOf(fighter);
    for (const n of nodes) expect(camp.getByTestId(`skill-node-${n.id}`)).toBeTruthy();
    const entry = nodes.filter(n => n.roots.length > 0).sort((a, b) => a.cost - b.cost)[0];
    expect(entry.cost).toBeLessThanOrEqual(4);
    const beyond = nodes.find(n => n.roots.length === 0 && n.links.includes(entry.id))!;
    expect(camp.getByTestId(`skill-node-${beyond.id}`).props.accessibilityLabel).toMatch(/locked/);

    // A locked node can be read but not bought
    fireEvent.press(camp.getByTestId(`skill-node-${beyond.id}`));
    expect(camp.getByTestId('skill-detail')).toBeTruthy();
    expect(camp.getAllByText(beyond.text).length).toBeGreaterThan(0);
    expect(camp.getByText(new RegExp(`Links to: .*${entry.name}`))).toBeTruthy();
    fireEvent.press(camp.getByTestId('skill-buy'));
    expect(camp.current().skillNodes[fighter]).toBeUndefined();

    // A node next to a passive is buyable
    fireEvent.press(camp.getByTestId(`skill-node-${entry.id}`));
    fireEvent.press(camp.getByTestId('skill-buy'));
    expect(camp.current().skillNodes[fighter]).toEqual([entry.id]);
    camp.sync();
    expect(camp.getByTestId(`skill-node-${entry.id}`).props.accessibilityLabel).toMatch(/owned/);
    expect(camp.getByTestId(`skill-node-${beyond.id}`).props.accessibilityLabel).not.toMatch(/locked/);
    // This fighter's own pool: 4 earned minus what it spent
    expect(camp.getByTestId('skill-tree-stars')).toHaveTextContent(new RegExp(`${4 - entry.cost}/ 4`));

    // Refund it from its detail sheet
    fireEvent.press(camp.getByTestId(`skill-node-${entry.id}`));
    fireEvent.press(camp.getByTestId('skill-refund-node'));
    expect(camp.current().skillNodes[fighter]).toBeUndefined();
  });

  it('Workshop is locked until unlocked, sells 1-tier Charm Belt, Evolution Lab (-1 step/tier Overcharge) & Armory upgrades, all refundable', () => {
    const weapon = CAMPAIGN_WEAPONS[0];
    // Charm Belt is sold once charm slots have been taught (1-tier Workshop 6th slot at 4800¢)
    const charmBeltDef = getUpgrade('charm_belt');
    expect(charmBeltDef.costs).toEqual([4800]);
    const evoLabDef = getUpgrade('evolution_lab');
    expect(evoLabDef.description(1)).toMatch(/1 fewer step to power up again \(minimum 2\)/i);
    expect(evoLabDef.description(2)).toMatch(/2 fewer steps to power up again \(minimum 2\)/i);

    const charmSlotsLevel = LEVELS.find(l => l.introduces === UPGRADES.find(u => u.id === 'charm_belt')!.mechanic);
    const locked: AdventureSave = {
      ...createNewSave(),
      coins: 5500,
      coinsUnlocked: true,
      stars: { [MAIN_LEVELS[0].id]: 2, ...(charmSlotsLevel ? { [charmSlotsLevel.id]: 1 } : {}) },
      armory: [weapon],
    };
    const first = render(wrap(<Camp save={locked} initialTab="workshop" onChange={() => {}} onClose={() => {}} />));
    expect(first.getByTestId('camp-workshop-locked')).toBeTruthy();
    expect(first.queryByTestId('camp-upgrade-charm_belt')).toBeNull();
    first.unmount();

    const camp = renderCamp({ ...locked, workshopUnlocked: true }, 'workshop');
    expect(camp.getByTestId('camp-upgrade-charm_belt')).toBeTruthy();
    // Evolution Lab waits for the evolutions lesson
    expect(camp.queryByTestId('camp-upgrade-evolution_lab')).toBeNull();
    expect(camp.getByTestId(`camp-weapon-upgrade-${weapon}`)).toBeTruthy();

    fireEvent.press(camp.getByTestId('camp-buy-upgrade-charm_belt'));
    expect(camp.current().upgrades.charm_belt).toBe(1);
    expect(camp.current().coins).toBe(700);
    camp.sync();
    fireEvent.press(camp.getByTestId('camp-refund-upgrade-charm_belt'));
    expect(camp.current().upgrades.charm_belt).toBeUndefined();
    expect(camp.current().coins).toBe(5500);
    camp.unmount();

    // Once evolutions mechanic is seen, Evolution Lab appears with Overcharge step-reduction description
    const withEvo = renderCamp(
      { ...locked, workshopUnlocked: true, seenMechanics: [...locked.seenMechanics, 'evolutions'] },
      'workshop'
    );
    expect(withEvo.getByTestId('camp-upgrade-evolution_lab')).toBeTruthy();
    expect(withEvo.getByText(/Permanent evolutions need 1 fewer step to power up again \(minimum 2\)/i)).toBeTruthy();
  });

  it('Armory fills 3 base charm slots via inspect + Equip button, shows next Boss locked ghost slot once armory exceeds slots, refuses a 4th charm until 1-10 cleared, and unequips via Unequip button', () => {
    const armory = CAMPAIGN_WEAPONS.slice(0, 4);
    const camp = renderCamp({ ...createNewSave(), coinsUnlocked: true, armory }, 'armory');

    // Progressive disclosure: shows only the next locked milestone slot (Boss 1 = slot 4) once armory > 3, hiding slot 5 until slot 4 unlocks
    expect(camp.getByTestId('camp-slot-locked-4')).toBeTruthy();
    expect(camp.queryByTestId('camp-slot-locked-5')).toBeNull();
    fireEvent.press(camp.getByTestId('camp-slot-locked-4'));
    expect(camp.getByTestId('camp-slot-milestone-tip')).toHaveTextContent(/1-10|4th weapon slot/i);

    // Single-tapping an Armory tile inspects it without equipping immediately; Equip button equips it
    fireEvent.press(camp.getByTestId(`camp-armory-${armory[0]}`));
    expect(equippedCharms(camp.current())).toEqual([]);
    expect(camp.getByTestId(`weapon-explainer-${armory[0]}`)).toBeTruthy();
    fireEvent.press(camp.getByTestId('camp-equip-btn'));
    camp.sync();
    expect(equippedCharms(camp.current())).toEqual([armory[0]]);

    // Equip the remaining two slots via inspect -> Equip button
    for (const id of armory.slice(1, 3)) {
      fireEvent.press(camp.getByTestId(`camp-armory-${id}`));
      fireEvent.press(camp.getByTestId('camp-equip-btn'));
      camp.sync();
    }
    expect(equippedCharms(camp.current())).toEqual(armory.slice(0, 3));

    // Trying to equip a 4th charm when full shows Belt Full notice and keeps 3 slots intact
    fireEvent.press(camp.getByTestId(`camp-armory-${armory[3]}`));
    fireEvent.press(camp.getByTestId('camp-equip-btn'));
    expect(camp.getByTestId('camp-charms-full')).toBeTruthy();
    expect(equippedCharms(camp.current())).toEqual(armory.slice(0, 3));

    // Tapping an equipped belt slot inspects that weapon without unequipping; Unequip takes it off
    fireEvent.press(camp.getByTestId('camp-slot-0'));
    expect(camp.getByTestId(`weapon-explainer-${armory[0]}`)).toBeTruthy();
    expect(equippedCharms(camp.current())).toEqual(armory.slice(0, 3));
    fireEvent.press(camp.getByTestId('camp-equip-btn'));
    camp.sync();
    expect(equippedCharms(camp.current())).toEqual(armory.slice(1, 3));
    camp.unmount();

    // Clearing World 1 Boss (1-10) unlocks slot 4, and World 2 Boss (2-10) unlocks slot 5
    const postBoss = renderCamp(
      { ...createNewSave(), coinsUnlocked: true, armory, stars: { '1-10': 1, '2-10': 1 } },
      'armory'
    );
    expect(postBoss.getByTestId('camp-slot-3')).toBeTruthy();
    expect(postBoss.getByTestId('camp-slot-4')).toBeTruthy();
    expect(postBoss.queryByTestId('camp-slot-locked-4')).toBeNull();
    expect(postBoss.queryByTestId('camp-slot-locked-5')).toBeNull();
  });
});

describe('Level preview loadout', () => {
  it('shows charm slots, W1/W2 locked ghost slots, fighter passives, and per-weapon evolutions', () => {
    // A level from after charms (1-4) and passives (1-5) have been introduced: the sheet shows both
    const level = MAIN_LEVELS.find(l => l.id === '1-5')!;
    const armory = ['blast-powder', 'flint-spark'];
    const [blastEvoA] = evolutionsForWeapon('blast-powder');
    const [flintEvoA] = evolutionsForWeapon('flint-spark');
    let save: AdventureSave = {
      ...createNewSave(),
      coinsUnlocked: true,
      stars: { [MAIN_LEVELS[0].id]: 3 },
      seenMechanics: ['charm', 'evolutions'],
      unlockedFighters: ['Orange Tabby', 'Sly Fox'],
      armory,
      unlockedWeaponEvolutions: [blastEvoA.id, flintEvoA.id],
      equippedEvolutions: { 'blast-powder': blastEvoA.id, 'flint-spark': flintEvoA.id },
    };
    const onCharm = jest.fn((id: string) => { save = toggleCharm(save, id); });
    const props = { level, onClose: () => {}, onPlay: () => {}, onSelectFighter: () => {}, onSelectCharm: onCharm, onShowMechanic: () => {} };
    const view = render(wrap(<LevelPreview {...props} save={save} />));

    expect(view.getByTestId('preview-charm-slots')).toBeTruthy();
    expect(view.getByTestId('preview-slot-2')).toBeTruthy();
    expect(view.queryByTestId('preview-slot-3')).toBeNull();
    // Locked Boss 1 slot stays hidden while armory.length <= 3 unlocked slots
    expect(view.queryByTestId('preview-slot-locked-4')).toBeNull();
    expect(view.getByTestId('preview-passives')).toBeTruthy();

    fireEvent.press(view.getByTestId('preview-tab-loadout'));
    // Single-tap inspects without immediately equipping; Equip button above the card equips it
    fireEvent.press(view.getByTestId(`charm-${armory[0]}`));
    expect(onCharm).not.toHaveBeenCalled();
    expect(view.getByTestId(`weapon-explainer-${armory[0]}`)).toBeTruthy();
    fireEvent.press(view.getByTestId('preview-equip-btn'));
    expect(onCharm).toHaveBeenCalledTimes(1);
    view.rerender(wrap(<LevelPreview {...props} save={save} />));

    // Inspect second weapon, then equip it via the Equip button
    fireEvent.press(view.getByTestId(`charm-${armory[1]}`));
    expect(onCharm).toHaveBeenCalledTimes(1);
    expect(view.getByTestId(`weapon-explainer-${armory[1]}`)).toBeTruthy();
    fireEvent.press(view.getByTestId('preview-equip-btn'));
    expect(onCharm).toHaveBeenCalledTimes(2);
    view.rerender(wrap(<LevelPreview {...props} save={save} />));
    expect(view.getByTestId('preview-evolutions')).toBeTruthy();
    expect(view.getByTestId(`preview-evo-${blastEvoA.id}`)).toBeTruthy();
    expect(view.getByTestId(`preview-evo-${flintEvoA.id}`)).toBeTruthy();
  });

  it('lists a level hazard', () => {
    const level = LEVELS.find(l => l.rules.hazards?.snares || l.rules.hazards?.timeBombs);
    if (!level) throw new Error('Expected a level with snares or timeBombs');
    const view = render(wrap(
      <LevelPreview level={level} save={createNewSave()} onClose={() => {}} onPlay={() => {}} onSelectFighter={() => {}} onSelectCharm={() => {}} onShowMechanic={() => {}} />
    ));
    expect(view.getByTestId('preview-hazards')).toBeTruthy();
  });
});

describe('Field Guide', () => {
  it('Evolutions Guide (`guide-tab-evolutions`) shows unlocked evolutions and spoiler-free locked requirement cards (reusing BountyCard)', () => {
    const [armedEvo, forgedEvo, lockedEvo] = evolutionsForWeapon('blast-powder');
    const save: AdventureSave = {
      ...createNewSave(),
      armory: ['blast-powder'],
      charms: ['blast-powder'],
      unlockedWeaponEvolutions: [armedEvo.id, forgedEvo.id],
      equippedEvolutions: { 'blast-powder': armedEvo.id },
      discoveredEvolutions: [forgedEvo.id],
    };
    const view = render(wrap(<FieldGuide save={save} onClose={() => {}} />));
    fireEvent.press(view.getByTestId('guide-tab-evolutions'));
    expect(view.getByTestId('guide-evolutions-how')).toBeTruthy();
    expect(view.getByTestId('guide-tab-evolutions')).toHaveTextContent('EVOLUTIONS', { exact: false });
    expect(view.getByText(`2/${WEAPON_EVOLUTIONS.length}`)).toBeTruthy();
    expect(view.getByTestId('guide-evo-filter-locked')).toBeTruthy();

    // Default view shows unlocked evolutions + spoiler-free locked 3rd evolution with lock icon & reused BountyCard
    expect(view.getByTestId('guide-evo-weapon-blast-powder')).toBeTruthy();
    expect(view.getByTestId(`guide-evo-${armedEvo.id}`)).toBeTruthy();
    expect(view.getByText(armedEvo.name)).toBeTruthy();
    expect(view.getByText('EQUIPPED')).toBeTruthy();
    expect(view.getByTestId(`guide-evo-${forgedEvo.id}`)).toBeTruthy();
    expect(view.getByText(forgedEvo.name)).toBeTruthy();
    expect(view.getByText('TRIGGERED')).toBeTruthy();
    expect(view.getByTestId(`guide-evo-${lockedEvo.id}`)).toBeTruthy();
    expect(view.getByTestId(`evo-lock-icon-${lockedEvo.id}`)).toBeTruthy();
    expect(view.getByTestId(`evo-bounty-card-${lockedEvo.id}`)).toBeTruthy();
    expect(view.queryByText(lockedEvo.name)).toBeNull();
    expect(view.queryByText(lockedEvo.tagline)).toBeNull();

    // Searching "Blast Powder" shows the locked evolution requirement card, while searching the locked evo's hidden name does NOT spoil or match it
    fireEvent.changeText(view.getByTestId('guide-evo-search'), 'Blast Powder');
    expect(view.getByTestId(`guide-evo-${lockedEvo.id}`)).toBeTruthy();
    fireEvent.changeText(view.getByTestId('guide-evo-search'), lockedEvo.name);
    expect(view.queryByTestId(`guide-evo-${lockedEvo.id}`)).toBeNull();

    // Locked filter isolates locked requirement cards cleanly
    fireEvent.changeText(view.getByTestId('guide-evo-search'), 'Blast Powder');
    fireEvent.press(view.getByTestId('guide-evo-filter-locked'));
    expect(view.getByTestId(`guide-evo-${lockedEvo.id}`)).toBeTruthy();
    expect(view.queryByTestId(`guide-evo-${armedEvo.id}`)).toBeNull();
    expect(view.queryByTestId(`guide-evo-${forgedEvo.id}`)).toBeNull();

    // Triggered filter narrows cleanly to discovered evolutions only
    fireEvent.changeText(view.getByTestId('guide-evo-search'), '');
    fireEvent.press(view.getByTestId('guide-evo-filter-discovered'));
    expect(view.getByTestId(`guide-evo-${forgedEvo.id}`)).toBeTruthy();
    expect(view.queryByTestId(`guide-evo-${armedEvo.id}`)).toBeNull();
    expect(view.queryByTestId(`guide-evo-${lockedEvo.id}`)).toBeNull();
  });

  it('Fighters page explains passives and skill trees', () => {
    const view = render(wrap(<FieldGuide save={createNewSave()} onClose={() => {}} />));
    fireEvent.press(view.getByTestId('guide-tab-fighters'));
    expect(view.getByTestId('guide-skill-trees')).toBeTruthy();
    const tabby = getFighter('Orange Tabby');
    expect(view.getByText(new RegExp(getPassive(tabby.passives[0]).text.slice(0, 20).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')))).toBeTruthy();
  });
});

describe('Unlock reveals', () => {
  it('reveals the Workshop, a per-weapon Evolution (with trigger & duration), and a Boss 4th Weapon Slot unlock', () => {
    jest.useFakeTimers();
    let opened = false;
    const view = render(
      <UnlockReveal
        unlocks={[{ kind: 'feature', feature: 'workshop', star: 1 }]}
        save={createNewSave()}
        onUseFighter={() => {}}
        onEquipCharm={() => {}}
        onOpenFeature={f => { opened = f === 'workshop'; }}
        onDone={() => {}}
      />
    );
    expect(view.getByText('The Workshop unlocked!')).toBeTruthy();
    fireEvent.press(view.getByTestId('unlock-reveal'));
    act(() => { jest.advanceTimersByTime(1000); });
    fireEvent.press(view.getByTestId('unlock-primary'));
    expect(opened).toBe(true);

    const evo = evolutionsForWeapon('blast-powder')[0];
    view.rerender(
      <UnlockReveal
        unlocks={[{ kind: 'evolution', id: evo.id, star: 1, firstEvolution: true }]}
        save={{ ...createNewSave(), armory: ['blast-powder'] }}
        onUseFighter={() => {}}
        onEquipCharm={() => {}}
        onDone={() => {}}
      />
    );
    expect(view.getByText('New evolution unlocked!')).toBeTruthy();
    fireEvent.press(view.getByTestId('unlock-reveal'));
    act(() => { jest.advanceTimersByTime(1000); });
    expect(view.getByTestId('unlock-revealed-evolution')).toBeTruthy();
    expect(view.getByText(evo.name)).toBeTruthy();
    expect(view.getByText(`Trigger: ${evolutionConditionText(evo)}`)).toBeTruthy();

    // Boss 4th weapon slot expansion reveal
    view.rerender(
      <UnlockReveal
        unlocks={[{ kind: 'weapon_slot', slotNumber: 4, levelId: '1-10', star: 1 }]}
        save={{ ...createNewSave(), stars: { '1-10': 1 } }}
        onUseFighter={() => {}}
        onEquipCharm={() => {}}
        onDone={() => {}}
      />
    );
    fireEvent.press(view.getByTestId('unlock-reveal'));
    act(() => { jest.advanceTimersByTime(1000); });
    expect(view.getByTestId('unlock-slot-strip-4')).toBeTruthy();
  });

  it('a new fighter names its passives and points at its trial; once the trial is played the reveal explains them', () => {
    jest.useFakeTimers();
    const fox = getFighter('Sly Fox');
    const trial = LEVELS.find(l => l.branchOf && l.introduces === fox.signature);
    const reveal = (save: AdventureSave) => {
      const view = render(
        <UnlockReveal unlocks={[{ kind: 'fighter', name: fox.name, star: 3 }]} save={save} onUseFighter={() => {}} onEquipCharm={() => {}} onDone={() => {}} />
      );
      // The reward turns into view (UnlockReveal: about 0.8 s from the tap to the buttons)
      fireEvent.press(view.getByTestId('unlock-reveal'));
      act(() => { jest.advanceTimersByTime(1000); });
      return view;
    };
    if (trial) {
      const short = reveal(createNewSave());
      expect(short.getByText(new RegExp(trial.name))).toBeTruthy();
      for (const id of fox.passives) expect(short.queryByText(getPassive(id).text)).toBeNull();
      short.unmount();
    }
    const full = reveal({ ...createNewSave(), seenMechanics: [fox.signature] });
    for (const id of fox.passives) expect(full.getByText(getPassive(id).text)).toBeTruthy();
  });
});

describe('First-evolution lesson', () => {
  it('the level that grants the first weapon evolution starts straight from its preview, 2-1 stays focused on Ticking Clock, and 2-2 teaches evolutions', () => {
    const first = MAIN_LEVELS.find(l => starRewards(l).some(r => r.evolution))!;
    const before = MAIN_LEVELS.slice(0, mainIndexOf(first));
    const save: AdventureSave = {
      ...createNewSave(),
      plays: { [MAIN_LEVELS[0].id]: 1 },
      stars: Object.fromEntries(before.map(l => [l.id, 3])),
      coinsUnlocked: true,
      seenMechanics: before.map(l => l.introduces),
    };
    const view = render(wrap(<AdventureMode initialSave={save} onExit={() => {}} />));
    fireEvent.press(view.getByTestId(`map-node-${first.id}`));
    // The evolution is teased on the sheet as a reward; no page of text stands between the player and the boss
    fireEvent.press(view.getByTestId('preview-play'));
    expect(view.queryByTestId('lesson-modal')).toBeNull();
    expect(view.getByTestId('run-stage')).toBeTruthy();
    view.unmount();

    const next = MAIN_LEVELS[mainIndexOf(first) + 1]; // 2-1 Ticking Clock
    const evoLevel = MAIN_LEVELS.find(l => l.id === '2-2')!; // 2-2 Evolution Rising
    const evoId = starRewards(first).find(r => r.evolution)!.evolution!;
    const evo = getWeaponEvolution(evoId)!;
    const after: AdventureSave = {
      ...save,
      stars: { ...save.stars, [first.id]: 3 },
      seenMechanics: [...save.seenMechanics, first.introduces],
      armory: [...new Set([...save.armory, evo.weaponId])],
      charms: [evo.weaponId],
      unlockedWeaponEvolutions: [evoId],
      equippedEvolutions: { [evo.weaponId]: evoId },
    };
    // 2-1 does NOT prematurely pop the evolution lesson
    const second = render(wrap(<AdventureMode initialSave={after} onExit={() => {}} />));
    fireEvent.press(second.getByTestId(`map-node-${next.id}`));
    fireEvent.press(second.getByTestId('preview-play'));
    expect(second.queryAllByText(new RegExp(evo.name))).toHaveLength(0);
    second.unmount();

    // 2-2 (Evolution Rising) teaches evolutions on its preview sheet (and 2-3 pops the adaptive lesson if 2-2 was unseen)
    const after21: AdventureSave = {
      ...after,
      stars: { ...after.stars, [next.id]: 3 },
      seenMechanics: [...after.seenMechanics, next.introduces],
    };
    const third = render(wrap(<AdventureMode initialSave={after21} onExit={() => {}} />));
    fireEvent.press(third.getByTestId(`map-node-${evoLevel.id}`));
    expect(third.getByTestId('preview-lesson')).toBeTruthy();
    expect(third.queryAllByText(/Evolutions/i).length).toBeGreaterThan(0);
    third.unmount();
  });
});
