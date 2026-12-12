/**
 * Curated 3-Fighter Rescue Tiers, Camp Caged Silhouettes,
 * Armory Evolutions/Echo-Stone fixes, and Fighter/Passive Copy Clarity.
 */
import React from 'react';
import { fireEvent, render } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import {
  FIGHTERS,
  FIGHTER_COMPLEXITY_ORDER,
  FIGHTER_RESCUE_BADGES,
  STARTING_FIGHTERS,
  getFighter,
  sortLockedFightersByComplexity,
} from '@/adventure/data/fighters';
import { PASSIVES, getPassive } from '@/adventure/data/passives';
import { WEAPON_ROLES } from '@/adventure/data/weaponRoles';
import { MAP_KEYS, lockedFighters } from '@/adventure/data/mapKeys';
import { getLevel } from '@/adventure/data/levels';
import { createMaxedSave, createNewSave, createSaveBefore } from '@/adventure/progress';
import { createRun } from '@/adventure/engine/run';
import Camp from '@/adventure/components/Camp';
import FriendRescueModal, { RESCUE_OFFER_LIMIT } from '@/adventure/components/FriendRescueModal';
import { PassiveChip } from '@/adventure/components/PassiveChips';
import { describeLines } from '@/adventure/components/fightReplayText';
import type { AdventureSave } from '@/adventure/types';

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

describe('Curated 3-Fighter Rescue Tiers & Complexity Ordering', () => {
  it('orders all 14 rescuable fighters from simplest to most complex, starting with Sly Fox, Emperor Penguin, Corgi', () => {
    expect(RESCUE_OFFER_LIMIT).toBe(3);
    expect(FIGHTER_COMPLEXITY_ORDER).toEqual([
      'Sly Fox',
      'Emperor Penguin',
      'Corgi',
      'Cairn Turtle',
      'Panda',
      'Bandit Raccoon',
      'Monkey',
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
      unlockedFighters: ['Orange Tabby', ...FIGHTER_COMPLEXITY_ORDER.slice(0, 12)],
    };
    const screenFinal = render(
      wrap(
        <FriendRescueModal
          keyDef={MAP_KEYS[12]}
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

describe('Camp Roster Silhouettes and Armory Fixes', () => {
  it('renders unlocked fighter avatars and caged locked silhouettes without removed Skill Tree prompts or badges', () => {
    const save: AdventureSave = {
      ...createNewSave(),
      stars: { '1-1': 3, '1-2': 3, '1-3': 3 },
      unlockedFighters: ['Orange Tabby'],
    };
    const hub = render(wrap(<Camp save={save} onChange={() => {}} onClose={() => {}} />));
    expect(hub.queryByTestId('camp-badge-fighters')).toBeNull();
    expect(hub.queryByText(/Skill Tree/i)).toBeNull();
    expect(hub.getByText(/1\/15 friends rescued/i)).toBeTruthy();
    hub.unmount();

    const fightersView = render(
      wrap(<Camp save={save} onChange={() => {}} onClose={() => {}} initialTab="fighters" />)
    );
    expect(fightersView.getByTestId('camp-fighter-avatar-Orange Tabby')).toBeTruthy();
    expect(fightersView.queryByTestId('camp-fighter-star-nudge-Orange Tabby')).toBeNull();
    expect(fightersView.queryByTestId('camp-tree-badge-Orange Tabby')).toBeNull();
    expect(fightersView.queryByText(/Skill Limit/i)).toBeNull();
    // Locked fighters still render caged silhouettes (NOT `camp-fighter-avatar-*` which stays unlocked-only)
    expect(fightersView.getByTestId('camp-fighter-caged-Sly Fox')).toBeTruthy();
    expect(fightersView.getByTestId('camp-fighter-silhouette-Sly Fox')).toBeTruthy();
    expect(fightersView.queryByTestId('camp-fighter-avatar-Sly Fox')).toBeNull();
    expect(fightersView.getByTestId('camp-fighter-caged-March Hare')).toBeTruthy();
    fightersView.unmount();
  });

  it('uses "Match"/"Matches" instead of "Set"/"Sets" on Armory TRICKS & CHAINS role descriptions', () => {
    const tricks = WEAPON_ROLES.find(r => r.id === 'tricks')!;
    const chains = WEAPON_ROLES.find(r => r.id === 'chains')!;
    expect(tricks.blurb).toMatch(/every Match\./i);
    expect(tricks.blurb).not.toMatch(/every Set/i);
    expect(chains.blurb).toMatch(/Free Matches/i);
    expect(chains.blurb).not.toMatch(/Free Sets/i);

    const save: AdventureSave = {
      ...createNewSave(),
      stars: { '1-1': 3, '1-2': 3, '1-3': 3 },
      armory: ['snowball', 'echo-stone'],
      charms: ['snowball'],
    };
    const view = render(wrap(<Camp save={save} onChange={() => {}} onClose={() => {}} initialTab="armory" />));
    expect(view.queryByText(/every Set/i)).toBeNull();
    expect(view.queryByText(/Free Sets/i)).toBeNull();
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

describe('Fighter & Passive Copy Clarity (zero "set"/"sets" + concrete explanations)', () => {
  const SET_WORD_RE = /\bsets?\b/i;

  it('uses "match"/"matches" everywhere instead of "set"/"sets" across fighters and core passives', () => {
    for (const f of FIGHTERS) {
      expect(f.blurb).not.toMatch(SET_WORD_RE);
      expect(f.summary).not.toMatch(SET_WORD_RE);
    }
    for (const p of Object.values(PASSIVES)) {
      expect(p.text).not.toMatch(SET_WORD_RE);
    }
  });

  it('gives every fighter a 1-sentence, zero-number plain-English summary and gates full passive text behind Details toggles', () => {
    expect(getFighter('Sly Fox').summary).toBe('Speed Demon: powers up when you make matches quickly.');
    expect(getPassive('combo').text).toMatch(/^Keep matches within 6s to build Combo/i);

    for (const f of FIGHTERS) {
      // Zero digits, zero math operators, strictly one sentence
      expect({ fighter: f.name, summary: f.summary, hasDigits: /\d/.test(f.summary) }).toEqual({
        fighter: f.name,
        summary: f.summary,
        hasDigits: false,
      });
      expect({ fighter: f.name, hasMath: /[+×%]/.test(f.summary) }).toEqual({
        fighter: f.name,
        hasMath: false,
      });
      const sentenceEnds = f.summary.trim().match(/[.!?]/g) ?? [];
      expect({ fighter: f.name, sentenceEnds: sentenceEnds.length }).toEqual({
        fighter: f.name,
        sentenceEnds: 1,
      });
    }

    // FriendRescueModal shows the simple summary by default and hides passives until Details is tapped
    const key1 = MAP_KEYS[0];
    const save1 = createSaveBefore('1-5', { leaveKeysReady: true });
    const rescue = render(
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
    expect(rescue.getByTestId('rescue-summary-Sly Fox')).toHaveTextContent(
      'Speed Demon: powers up when you make matches quickly.'
    );
    expect(rescue.queryByTestId('rescue-passive-combo')).toBeNull();
    fireEvent.press(rescue.getByTestId('rescue-details-toggle-Sly Fox'));
    expect(rescue.getByTestId('rescue-passive-combo')).toBeTruthy();
    expect(rescue.getByText(/Keep matches within 6s to build Combo/i)).toBeTruthy();
    fireEvent.press(rescue.getByTestId('rescue-details-toggle-Sly Fox'));
    expect(rescue.queryByTestId('rescue-passive-combo')).toBeNull();
    rescue.unmount();

    // Camp Fighters tab shows simple summary by default and expands details on tap
    const campSave: AdventureSave = {
      ...createNewSave(),
      unlockedFighters: ['Orange Tabby', 'Sly Fox'],
    };
    const camp = render(wrap(<Camp save={campSave} onChange={() => {}} onClose={() => {}} initialTab="fighters" />));
    expect(camp.getByTestId('camp-fighter-summary-Sly Fox')).toHaveTextContent(
      'Speed Demon: powers up when you make matches quickly.'
    );
    expect(camp.queryByTestId('camp-passive-combo')).toBeNull();
    fireEvent.press(camp.getByTestId('camp-fighter-details-Sly Fox'));
    expect(camp.getByTestId('camp-passive-combo')).toBeTruthy();
    camp.unmount();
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

    expect(getFighter('Monkey').blurb).toMatch(/0\.5×/);
    expect(getFighter('Monkey').blurb).toMatch(/3×/);
    expect(getPassive('third_card_crown').text).toMatch(/0\.5×/);
    expect(getPassive('third_card_crown').text).toMatch(/3×/);

    expect(getFighter('Chill Capybara').blurb).toMatch(/Shading/i);
    expect(getFighter('Chill Capybara').blurb).toMatch(/Background Color/i);
    expect(getPassive('voltaic_storm').text).toMatch(/Shading/i);
    expect(getPassive('voltaic_storm').text).toMatch(/Background Color/i);

    expect(getFighter('March Hare').blurb).toMatch(/4\+ stacks/i);
    expect(getPassive('four_four_pocket').text).toMatch(/Peak Harmony/i);
  });

  it('keeps Rescue Key #1 descriptions kid-friendly for World 1 untimed fights (Emperor Penguin & Corgi)', () => {
    const penguin = getFighter('Emperor Penguin');
    const deepFreeze = getPassive('deep_freeze');
    expect(penguin.blurb).toMatch(/slow enemies.*freeze timers in timed fights/i);
    expect(penguin.blurb).not.toMatch(/freeze the clock/i);
    expect(deepFreeze.text).toMatch(/slows enemies.*freezes timers in timed fights/i);
    expect(deepFreeze.text).not.toMatch(/freezes the clock/i);

    const corgi = getFighter('Corgi');
    const zoomies = getPassive('zoomies');
    const fetch = getPassive('fetch');
    expect(corgi.blurb).toMatch(/glowing Power cards \(\+5 bonus damage\).*shimmering Holo bonus cards/i);
    expect(zoomies.text).toMatch(/glowing Power cards \(\+5 bonus damage\)/i);
    expect(fetch.text).toMatch(/glowing Power card \(\+5 bonus damage\).*shimmering Holo bonus card/i);
  });

  it('removes all leftover v0.1.284 old-species names, icons, HUD labels, and replay strings across all 5 swapped fighters', () => {
    const oldIcons = new Set([
      'lorc/snake',
      'skoll/cobra',
      'lorc/bestial-fangs',
      'lorc/hydra',
      'delapouite/kraken-tentacle',
      'lorc/octopus',
      'lorc/dragon-head',
      'lorc/frog',
      'lorc/jellyfish',
      'darkzaitzev/chameleon-glyph',
    ]);
    const bannedByFighter: Record<string, RegExp> = {
      'Sleepy Sloth': /\b(viper|snake|cobra|fangs?|venom(ous)?|scales?|rattler|hydra|coiled?|deathstrikes?|cold blood|shed(ding)?|acid|stalk|predator)\b/i,
      'Crafty Platypus': /\b(octopus|kraken|eight-arm|tentacle|ink|sucker|chameleon)\b/i,
      'Ember Tiger': /\b(drake|dragon|wyrm|scales?|breath)\b/i,
      'Plump Pig': /\b(frog|pond|lily|hop|leap|glass skin)\b/i,
      'Chill Capybara': /\b(jellyfish|medusa|bell|membrane|filament)\b/i,
    };

    for (const [fighterName, bannedRe] of Object.entries(bannedByFighter)) {
      const fighter = getFighter(fighterName);
      expect(oldIcons.has(fighter.icon)).toBe(false);
      expect(FIGHTER_RESCUE_BADGES[fighter.name] ?? '').not.toMatch(bannedRe);
      expect(fighter.blurb).not.toMatch(bannedRe);

      for (const pid of fighter.passives) {
        const p = getPassive(pid);
        expect(oldIcons.has(p.icon)).toBe(false);
        expect(p.name).not.toMatch(bannedRe);
        expect(p.text).not.toMatch(bannedRe);
      }
    }

    // PassiveChip renders Sloth "Nap Charge 1.50×!" instead of "COIL 1.50×!"
    const slothSave: AdventureSave = { ...createMaxedSave(), selectedFighter: 'Sleepy Sloth', charms: [] };
    let slothRun = createRun(getLevel('1-2'), slothSave, { seed: 5 });
    slothRun = { ...slothRun, passive: { ...slothRun.passive, viperFlurryStep: 0, viperCoilMult: 1.5 } };
    const chipView = render(wrap(<PassiveChip id="coiled_ambush" run={slothRun} />));
    expect(chipView.getByText('Nap Charge 1.50×!')).toBeTruthy();
    expect(chipView.queryByText(/coil/i)).toBeNull();
    chipView.unmount();

    // fightReplayText normalizes viper_strike & viper_overextend into cozy Sloth replay lines
    const replayLines = describeLines([
      { type: 'viper_strike', amount: 1, text: 'FANG 1 · 3s!' },
      { type: 'viper_strike', amount: 2, text: 'TWIN FANG!' },
      { type: 'viper_strike', amount: 3, text: 'DEATHSTRIKE ×2!' },
      { type: 'viper_overextend', amount: 1 },
    ]);
    for (const line of replayLines) {
      expect(line.label).toMatch(/^Slow Stretch:/);
      expect(line.label).not.toMatch(/coiled|fang|deathstrike|viper/i);
    }
  });
});
