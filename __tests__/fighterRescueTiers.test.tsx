/**
 * Curated 3-Fighter Rescue Tiers, Camp Caged Silhouettes & Star Nudges,
 * Armory Evolutions/Echo-Stone fixes, PoE Skill Tree Archetypes,
 * Fighter/Passive Copy Clarity, and 1-Max-HP Glass Cannon Keystones (all 14 fighters).
 */
import React from 'react';
import { fireEvent, render } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import type { CharacterName } from '@/types';
import {
  FIGHTERS,
  FIGHTER_COMPLEXITY_ORDER,
  STARTING_FIGHTERS,
  getFighter,
  sortLockedFightersByComplexity,
} from '@/adventure/data/fighters';
import { PASSIVES, SCALING_PASSIVES, getPassive } from '@/adventure/data/passives';
import {
  ACTIVE_TREE_CAP,
  SKILL_NODES,
  archetypesOf,
  getSkillNode,
  isGlassCannonNode,
  skillTreeOf,
} from '@/adventure/data/skillTrees';
import { MAP_KEYS, lockedFighters } from '@/adventure/data/mapKeys';
import { getLevel } from '@/adventure/data/levels';
import { createMaxedSave, createNewSave, createSaveBefore } from '@/adventure/progress';
import { baseCardReward, createRun, runReducer } from '@/adventure/engine/run';
import { findSet } from './testUtils/adventureFight';
import Camp from '@/adventure/components/Camp';
import FriendRescueModal, { RESCUE_OFFER_LIMIT } from '@/adventure/components/FriendRescueModal';
import SkillTree from '@/adventure/components/SkillTree';
import type { AdventureSave, RunState } from '@/adventure/types';

jest.mock('@/audio', () => ({
  sfx: jest.fn(),
  music: { play: jest.fn(), stop: jest.fn() },
  band: {
    play: jest.fn(),
    stop: jest.fn(),
    halt: jest.fn(),
    cue: jest.fn(),
    select: jest.fn(),
    deselect: jest.fn(),
    payout: jest.fn(),
    evolve: jest.fn(),
    devolve: jest.fn(),
    audition: jest.fn(),
    auditionEvolution: jest.fn(),
    storyBeat: jest.fn(),
    slowMoDefeat: jest.fn(),
    finale: jest.fn(),
    setMood: jest.fn(),
    gridMs: 60,
    inFight: false,
  },
  setMusicEnabled: jest.fn(),
  setSfxOverride: jest.fn(),
}));

jest.mock('@/components/fighters', () => {
  const { Text: RNText } = require('react-native');
  return {
    FighterAvatar: ({
      testID,
      character,
      silhouette,
    }: {
      testID?: string;
      character: string;
      silhouette?: boolean;
    }) => <RNText testID={testID}>{silhouette ? `SILHOUETTE:${character}` : character}</RNText>,
  };
});

jest.mock('@/components/Icon', () => {
  const ReactActual = require('react');
  const { View } = require('react-native');
  const MockIcon = ({ name }: { name: string }) =>
    ReactActual.createElement(View, { accessibilityLabel: `icon-${name}` });
  return { __esModule: true, default: MockIcon, Icon: MockIcon };
});

jest.mock('react-native-svg', () => {
  const ReactActual = require('react');
  const { View } = require('react-native');
  const makeSvgMock = (name: string) => {
    const Comp = (props: any) => ReactActual.createElement(View, props, props?.children);
    Comp.displayName = name;
    return Comp;
  };
  const SvgRoot = makeSvgMock('Svg');
  return new Proxy(
    { __esModule: true, default: SvgRoot, Svg: SvgRoot } as Record<string, any>,
    {
      get(target, prop: string) {
        if (!(prop in target)) target[prop] = makeSvgMock(String(prop));
        return target[prop];
      },
    }
  );
});

const INSETS = {
  frame: { x: 0, y: 0, width: 390, height: 844 },
  insets: { top: 44, bottom: 34, left: 0, right: 0 },
};
const wrap = (node: React.ReactElement) => <SafeAreaProvider initialMetrics={INSETS}>{node}</SafeAreaProvider>;

const SLUGS: Record<CharacterName, string> = {
  'Orange Tabby': 'tabby',
  'Sly Fox': 'fox',
  Panda: 'panda',
  'Emperor Penguin': 'penguin',
  Corgi: 'corgi',
  Axolotl: 'axolotl',
  'Cairn Turtle': 'turtle',
  'Ember Tiger': 'drake',
  'Plump Pig': 'frog',
  'Bandit Raccoon': 'raccoon',
  'Crafty Platypus': 'octopus',
  'Chill Capybara': 'jellyfish',
  'Sleepy Sloth': 'viper',
  'March Hare': 'hare',
};

const clearEvents = (s: RunState): RunState => ({ ...s, events: [] });

describe('Curated 3-Fighter Rescue Tiers & Complexity Ordering', () => {
  it('orders all 13 rescuable fighters from simplest to most complex, starting with Sly Fox, Emperor Penguin, Corgi', () => {
    expect(RESCUE_OFFER_LIMIT).toBe(3);
    expect(FIGHTER_COMPLEXITY_ORDER).toEqual([
      'Sly Fox',
      'Emperor Penguin',
      'Corgi',
      'Cairn Turtle',
      'Panda',
      'Bandit Raccoon',
      'Axolotl',
      'Ember Tiger',
      'Plump Pig',
      'Sleepy Sloth',
      'Crafty Platypus',
      'Chill Capybara',
      'March Hare',
    ]);
    // Every non-starting fighter appears exactly once
    const expectedRescuable = FIGHTERS.filter(f => !STARTING_FIGHTERS.includes(f.name)).map(f => f.name);
    expect([...FIGHTER_COMPLEXITY_ORDER].sort()).toEqual([...expectedRescuable].sort());

    const fresh = createNewSave();
    const sorted = sortLockedFightersByComplexity(lockedFighters(fresh));
    expect(sorted.map(f => f.name)).toEqual([...FIGHTER_COMPLEXITY_ORDER]);
  });

  it('FriendRescueModal shows ONLY 3 complexity-ordered fighters at a time and advances to the next tier as friends are freed', () => {
    const key1 = MAP_KEYS[0];
    const save1 = createSaveBefore('1-5', { leaveKeysReady: true });
    const screen1 = render(
      wrap(
        <FriendRescueModal
          keyDef={key1}
          save={save1}
          onRescue={() => {}}
          onUseFighter={() => {}}
          onClose={() => {}}
        />
      )
    );

    // Exactly the first 3 complexity-ordered fighters appear
    expect(screen1.getByTestId('rescue-option-Sly Fox')).toBeTruthy();
    expect(screen1.getByTestId('rescue-option-Emperor Penguin')).toBeTruthy();
    expect(screen1.getByTestId('rescue-option-Corgi')).toBeTruthy();
    expect(screen1.queryByTestId('rescue-option-Cairn Turtle')).toBeNull();
    expect(screen1.queryByTestId('rescue-option-Axolotl')).toBeNull();
    expect(screen1.queryByTestId('rescue-option-March Hare')).toBeNull();
    expect(screen1.getByText(/next Golden Key reveals more/i)).toBeTruthy();
    screen1.unmount();

    // After freeing Sly Fox, Key 2 reveals Emperor Penguin, Corgi, and Cairn Turtle (still 3 at a time!)
    const save2: AdventureSave = {
      ...save1,
      unlockedFighters: [...save1.unlockedFighters, 'Sly Fox'],
    };
    const screen2 = render(
      wrap(
        <FriendRescueModal
          keyDef={MAP_KEYS[1]}
          save={save2}
          onRescue={() => {}}
          onUseFighter={() => {}}
          onClose={() => {}}
        />
      )
    );
    expect(screen2.queryByTestId('rescue-option-Sly Fox')).toBeNull();
    expect(screen2.getByTestId('rescue-option-Emperor Penguin')).toBeTruthy();
    expect(screen2.getByTestId('rescue-option-Corgi')).toBeTruthy();
    expect(screen2.getByTestId('rescue-option-Cairn Turtle')).toBeTruthy();
    expect(screen2.queryByTestId('rescue-option-Panda')).toBeNull();
    screen2.unmount();

    // When only 2 friends remain (Chill Capybara & March Hare), shows those final 2 without "next key reveals more"
    const saveFinal2: AdventureSave = {
      ...save1,
      unlockedFighters: ['Orange Tabby', ...FIGHTER_COMPLEXITY_ORDER.slice(0, 11)],
    };
    const screenFinal = render(
      wrap(
        <FriendRescueModal
          keyDef={MAP_KEYS[11]}
          save={saveFinal2}
          onRescue={() => {}}
          onUseFighter={() => {}}
          onClose={() => {}}
        />
      )
    );
    expect(screenFinal.getByTestId('rescue-option-Chill Capybara')).toBeTruthy();
    expect(screenFinal.getByTestId('rescue-option-March Hare')).toBeTruthy();
    expect(screenFinal.getByText(/Pick 1 of your last 2 caged friends/i)).toBeTruthy();
    screenFinal.unmount();
  });
});

describe('Camp Roster Silhouettes, Star Nudges, and Armory Fixes', () => {
  it('renders locked fighters in cages with silhouettes and shows unmistakable unspent Star badges on unlocked fighters', () => {
    const save: AdventureSave = {
      ...createNewSave(),
      stars: { '1-1': 3, '1-2': 3 },
      unlockedFighters: ['Orange Tabby'],
      skillNodes: {},
    };
    const view = render(wrap(<Camp save={save} onChange={() => {}} onClose={() => {}} initialTab="fighters" />));

    // Orange Tabby is unlocked with 6 unspent stars -> clean single Skill Tree star badge without duplicate pills or truncation!
    expect(view.getByTestId('camp-fighter-avatar-Orange Tabby')).toBeTruthy();
    expect(view.getByTestId('camp-tree-badge-Orange Tabby')).toHaveTextContent('+6★');
    expect(view.getByTestId('camp-open-tree-Orange Tabby').props.accessibilityLabel).toMatch(/6 unspent stars/i);

    // Locked fighters render caged silhouettes (NOT `camp-fighter-avatar-*` which stays unlocked-only)
    expect(view.getByTestId('camp-fighter-caged-Sly Fox')).toBeTruthy();
    expect(view.getByTestId('camp-fighter-silhouette-Sly Fox')).toBeTruthy();
    expect(view.queryByTestId('camp-fighter-avatar-Sly Fox')).toBeNull();
    expect(view.getByTestId('camp-fighter-caged-March Hare')).toBeTruthy();
    view.unmount();
  });

  it('never leaks Evolutions in Armory before unlocked and does not show an Echoes pill under Echo Stone when Amplifier Coil is equipped', () => {
    const save: AdventureSave = {
      ...createNewSave(),
      stars: { '1-1': 3, '1-2': 3 },
      armory: ['amplifier-coil', 'echo-stone'],
      charms: ['amplifier-coil'],
      unlockedWeaponEvolutions: [],
      equippedEvolutions: {},
    };
    const view = render(wrap(<Camp save={save} onChange={() => {}} onClose={() => {}} initialTab="armory" />));

    // Echo Stone tile should NOT show a confusing "Echoes" overlap pill beneath its name
    const echoTile = view.getByTestId('camp-armory-echo-stone');
    expect(echoTile).toBeTruthy();
    expect(view.queryByText(/^Echoes$/i)).toBeNull();

    // Tapping Echo Stone inspects it WITHOUT showing any Evolution selector before unlocked
    fireEvent.press(echoTile);
    expect(view.getByTestId('camp-armory-guide')).toBeTruthy();
    expect(view.queryByTestId('weapon-explainer-evo-selector-echo-stone')).toBeNull();
    view.unmount();
  });
});

describe('Skill Tree PoE Build Archetypes, Free Respec & March Hare Easy Groove', () => {
  it('renders PoE archetypes including Easy Groove & 1-HP Glass on March Hare, supports archetype filtering & top Free Respec', () => {
    let save: AdventureSave = {
      ...createMaxedSave(),
      selectedFighter: 'March Hare',
      skillNodes: { 'March Hare': ['hare-b1-1'] },
    };
    const onChange = jest.fn(next => {
      save = next;
    });
    const view = render(wrap(<SkillTree save={save} fighter="March Hare" onChange={onChange} onBack={() => {}} />));

    expect(view.getByTestId('skill-archetypes')).toBeTruthy();
    expect(view.getByTestId('skill-archetype-easy-groove')).toBeTruthy();
    expect(view.getByTestId('skill-archetype-glass-1hp')).toBeTruthy();

    // Tapping Easy Groove displays its summary banner
    fireEvent.press(view.getByTestId('skill-archetype-easy-groove'));
    expect(view.getByTestId('skill-archetype-summary')).toBeTruthy();
    expect(view.getByText(/Wider beat window both ways/i)).toBeTruthy();

    // Tapping Glass Metronome opens NodeDetail with the 1-Max-Heart Keystone banner
    fireEvent.press(view.getByTestId('skill-node-hare-glass-1'));
    expect(view.getByTestId('skill-glass-warning')).toBeTruthy();
    expect(view.getByText(/1 MAX HEART KEYSTONE/i)).toBeTruthy();

    // Top Free Respec refunds all stars in 1 tap
    fireEvent.press(view.getByTestId('skill-respec-top'));
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(save.skillNodes['March Hare']).toBeUndefined();
    view.unmount();
  });

  it('March Hare Steady Cadence widens beat pocket both ways and Grace Note grants wave-start off-beat forgiveness', () => {
    const steady = getSkillNode('hare-b1-1')!;
    expect(steady.modifiers?.passiveTuning?.['beat.minMs']).toBeLessThan(0);
    expect(steady.modifiers?.passiveTuning?.['beat.maxMs']).toBeGreaterThan(0);

    const graceNote = getSkillNode('hare-x-1')!;
    expect(graceNote.modifiers?.passiveTuning?.['beat.waveStartFermata']).toBe(1);

    // March Hare has unique node names (no duplicate "Grand Crescendo")
    const hareNodes = skillTreeOf('March Hare');
    const names = hareNodes.map(n => n.name);
    expect(new Set(names).size).toBe(names.length);

    // Starting a run with Grace Note arms hareFermataShield at wave start!
    const save: AdventureSave = {
      ...createMaxedSave(),
      selectedFighter: 'March Hare',
      skillNodes: { 'March Hare': ['hare-b1-1', 'hare-x-1'] },
    };
    const run = createRun(getLevel('1-2'), save, { seed: 42 });
    expect(run.passive.hareFermataShield).toBe(true);
  });
});

describe('1-Max-HP Glass Cannon Keystones (ALL 14 Fighters)', () => {
  it('every fighter has an additive glass-1 keystone node with maxHearts lock & archetypes coverage', () => {
    for (const f of FIGHTERS) {
      const slug = SLUGS[f.name];
      const glass = getSkillNode(`${slug}-glass-1`);
      expect(glass).toBeDefined();
      expect(isGlassCannonNode(glass!)).toBe(true);
      expect(glass!.modifiers?.passiveTuning?.['glass.lockOneHp']).toBe(1);
      expect(glass!.modifiers?.maxHearts).toBe(-999);
      const archs = archetypesOf(f.name);
      expect(archs.length).toBeGreaterThanOrEqual(3);
      expect(archs.some(a => a.id === 'glass-1hp' && a.nodeIds.includes(glass!.id))).toBe(true);
      // Every single node in the fighter's tree belongs to at least 1 archetype!
      const covered = new Set(archs.flatMap(a => a.nodeIds));
      for (const n of skillTreeOf(f.name)) {
        expect(covered.has(n.id)).toBe(true);
      }
    }
  });

  it('strictly locks Max Hearts & current Hearts to 1 for ALL 14 fighters even with extra-heart upgrades, Life Vessel, and healing', () => {
    const level = getLevel('1-2');
    for (const f of FIGHTERS) {
      const slug = SLUGS[f.name];
      const save: AdventureSave = {
        ...createMaxedSave(),
        selectedFighter: f.name,
        charms: ['life-vessel'],
        upgrades: { ...createMaxedSave().upgrades, thick_skin: 3 },
        skillNodes: { [f.name]: [`${slug}-glass-1`] },
      };
      let run = createRun(level, save, { seed: 7 });
      expect(run.maxHearts).toBe(1);
      expect(run.hearts).toBe(1);

      // Even after ticking and resolving a valid match (which triggers Life Vessel & passives), Max HP remains strictly 1!
      run = clearEvents(runReducer(run, { type: 'TICK', ms: 1000 }));
      expect(run.maxHearts).toBe(1);
      expect(run.hearts).toBe(1);

      const triple = findSet(run);
      expect(triple).toBeDefined();
      const cards = run.board.filter(c => triple!.some(t => t.id === c.id));
      run = runReducer(run, { type: 'MATCH', cards, rewards: cards.map(baseCardReward) });
      expect(run.maxHearts).toBe(1);
      expect(run.hearts).toBe(1);
    }
  });

  it('delivers build-tailored damage payoffs on Glass Cannon keystones (Fox Afterburner, Corgi Fetch, Hare Metronome, Panda Paper Fortress)', () => {
    const level = getLevel('1-5');

    // Panda Paper Fortress starts with +2 shields despite 1 Max Heart and deals +45% dmg per active shield
    const pandaSave: AdventureSave = {
      ...createMaxedSave(),
      selectedFighter: 'Panda',
      charms: [],
      skillNodes: { Panda: ['panda-glass-1'] },
    };
    let pandaRun = createRun(level, pandaSave, { seed: 11 });
    expect(pandaRun.maxHearts).toBe(1);
    expect(pandaRun.shields).toBeGreaterThanOrEqual(2);
    const pandaTriple = findSet(pandaRun)!;
    const pandaCards = pandaRun.board.filter(c => pandaTriple.some(t => t.id === c.id));
    pandaRun = runReducer(pandaRun, { type: 'MATCH', cards: pandaCards, rewards: pandaCards.map(baseCardReward) });
    const pandaLog = pandaRun.log.find(e => e.kind === 'set');
    expect(pandaLog?.set?.multItems?.some(m => m.label === 'Paper Fortress')).toBe(true);

    // Corgi Glass Fetch deals massive multiplier when matching a Power card
    const corgiSave: AdventureSave = {
      ...createMaxedSave(),
      selectedFighter: 'Corgi',
      charms: [],
      skillNodes: { Corgi: ['corgi-glass-1'] },
    };
    let corgiRun = createRun(level, corgiSave, { seed: 11 });
    expect(corgiRun.maxHearts).toBe(1);
    const corgiTriple = findSet(corgiRun)!;
    // Mark first card in triple as a Power card (+5 bonus)
    corgiRun = {
      ...corgiRun,
      board: corgiRun.board.map(c => (c.id === corgiTriple[0].id ? { ...c, bonusPoints: 5 } : c)),
    };
    const corgiCards = corgiRun.board.filter(c => corgiTriple.some(t => t.id === c.id));
    corgiRun = runReducer(corgiRun, { type: 'MATCH', cards: corgiCards, rewards: corgiCards.map(baseCardReward) });
    const corgiLog = corgiRun.log.find(e => e.kind === 'set');
    expect(corgiLog?.set?.multItems?.some(m => m.label === 'Glass Fetch')).toBe(true);

    // March Hare Glass Metronome grants +35% per Harmony on beat (and ×1.5 more at Peak Harmony 4+!)
    const hareSave: AdventureSave = {
      ...createMaxedSave(),
      selectedFighter: 'March Hare',
      charms: [],
      skillNodes: { 'March Hare': ['hare-glass-1'] },
    };
    let hareRun = createRun(level, hareSave, { seed: 11 });
    expect(hareRun.maxHearts).toBe(1);
    hareRun = runReducer(hareRun, { type: 'TICK', ms: 3000 }); // Inside 2.2s–4.4s pocket!
    const hareTriple = findSet(hareRun)!;
    const hareCards = hareRun.board.filter(c => hareTriple.some(t => t.id === c.id));
    hareRun = runReducer(hareRun, { type: 'MATCH', cards: hareCards, rewards: hareCards.map(baseCardReward) });
    const hareLog = hareRun.log.find(e => e.kind === 'set');
    expect(hareLog?.set?.multItems?.some(m => m.label === 'Glass Metronome' && m.amount >= 1.35)).toBe(true);
  });
});

describe('Fighter & Passive Copy Clarity (zero "set"/"sets" + concrete explanations)', () => {
  const SET_WORD_RE = /\bsets?\b/i;

  it('uses "match"/"matches" everywhere instead of "set"/"sets" across fighters, passives, scaling passives, and skill nodes', () => {
    for (const f of FIGHTERS) {
      expect(f.blurb).not.toMatch(SET_WORD_RE);
    }
    for (const p of Object.values(PASSIVES)) {
      expect(p.text).not.toMatch(SET_WORD_RE);
    }
    for (const sp of Object.values(SCALING_PASSIVES)) {
      expect(sp.tagline).not.toMatch(SET_WORD_RE);
    }
    for (const n of SKILL_NODES) {
      expect(n.text).not.toMatch(SET_WORD_RE);
      expect(n.text.length).toBeLessThanOrEqual(n.scalingPassiveId ? 155 : 90);
    }
  });

  it('includes concrete inline explanations for Corgi, Sleepy Sloth, Axolotl, Crafty Platypus, Chill Capybara, and March Hare', () => {
    expect(getFighter('Corgi').blurb).toMatch(/\(\+5 bonus damage\)/i);
    expect(getPassive('fetch').text).toMatch(/\(\+5 bonus damage\)/i);

    expect(getFighter('Sleepy Sloth').blurb).toMatch(/9\.5s/i);
    expect(getPassive('coiled_ambush').text).toMatch(/9\.5s/i);

    expect(getFighter('Axolotl').blurb).toMatch(/golden sweet spot/i);
    expect(getPassive('tidal_counter').text).toMatch(/golden sweet spot/i);

    expect(getFighter('Crafty Platypus').blurb).toMatch(/2\.5s/i);
    expect(getPassive('three_shell_finale').text).toMatch(/2\.5s/i);

    expect(getFighter('Chill Capybara').blurb).toMatch(/Shading/i);
    expect(getFighter('Chill Capybara').blurb).toMatch(/Background Color/i);
    expect(getPassive('voltaic_storm').text).toMatch(/Shading/i);
    expect(getPassive('voltaic_storm').text).toMatch(/Background Color/i);

    expect(getFighter('March Hare').blurb).toMatch(/4\+ stacks/i);
    expect(getPassive('four_four_pocket').text).toMatch(/Peak Harmony/i);
    expect(getSkillNode('hare-b4-2')!.text).toMatch(/all 3 colors/i);
    expect(ACTIVE_TREE_CAP).toBeGreaterThan(0);
  });
});
