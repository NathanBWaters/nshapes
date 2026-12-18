import React from 'react';
import { act, fireEvent, render } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import AdventureMap from '@/adventure/components/AdventureMap';
import Camp from '@/adventure/components/Camp';
import LevelPreview, {
  PLAYER_SWAPPED_BELT_COACH_KEY,
  shouldShowRainbowSwapCoach,
} from '@/adventure/components/LevelPreview';
import AdventureMode from '@/adventure/AdventureMode';
import { campTourCoachKeyFor, totalWorkshopSpend } from '@/adventure/coach';
import { getLevel } from '@/adventure/data/levels';
import {
  buyUpgrade,
  createSaveBefore,
  equippedCharms,
  markCoachMarkSeen,
} from '@/adventure/progress';
import type { AdventureSave } from '@/adventure/types';
import * as SpotlightContextModule from '@/spotlight/SpotlightContext';
import type { SpotlightContextValue } from '@/spotlight/SpotlightContext';
import type { TriggerTourOptions } from '@/spotlight/types';

jest.mock('@/components/fighters', () => {
  const { Text: T } = require('react-native');
  return { FighterAvatar: ({ character }: { character: string }) => <T>{character}</T> };
});
jest.mock('@/components/enemies', () => {
  const { Text: T } = require('react-native');
  return {
    EnemyAvatar: ({ enemy }: { enemy: string | { name: string } }) => (
      <T>{typeof enemy === 'string' ? enemy : enemy.name}</T>
    ),
  };
});
jest.mock('@/components/weapons', () => {
  const { Text: T } = require('react-native');
  return { WeaponAvatar: ({ weapon }: { weapon: { name: string } }) => <T>{weapon.name}</T> };
});
jest.mock('@/components/Icon', () => require('./testUtils/mockPresets').mockIconView());
jest.mock('react-native-svg', () => require('./testUtils/mockPresets').mockSvgProxy());
jest.mock('@/audio', () => {
  const band = new Proxy({}, { get: (_t, key) => (key === 'inFight' ? false : () => undefined) });
  return { sfx: jest.fn(), music: band, band, setMusicEnabled: jest.fn(), setSfxOverride: jest.fn() };
});
jest.mock('@/hooks/useReducedMotion', () => ({ useReducedMotion: () => true }));

const noop = () => {};
const INSETS = { frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 44, bottom: 34, left: 0, right: 0 } };
const wrap = (node: React.ReactElement) => <SafeAreaProvider initialMetrics={INSETS}>{node}</SafeAreaProvider>;

const makeMockSpotlight = (opts?: { seenIds?: string[] }) => {
  const seen = new Set<string>(opts?.seenIds ?? []);
  const registered = new Set<string>();
  const triggered: { id: string; opts?: TriggerTourOptions }[] = [];
  const ctx: SpotlightContextValue = {
    persisted: { version: 1, seenIds: [...seen], disabledAll: false },
    isActive: false,
    isBlockingActive: false,
    session: null,
    speaker: 'Orange Tabby',
    setSpeaker: jest.fn(),
    autoEnabled: true,
    setAutoEnabled: jest.fn(),
    triggerTour: jest.fn((tourId: string, triggerOpts?: TriggerTourOptions) => {
      if (!triggerOpts?.force && !triggerOpts?.allowReplay && seen.has(tourId)) return false;
      triggered.push({ id: tourId, opts: triggerOpts });
      seen.add(tourId);
      ctx.persisted = { ...ctx.persisted, seenIds: [...seen] };
      return true;
    }),
    next: jest.fn(),
    back: jest.fn(),
    skip: jest.fn(),
    exitAllTutorials: jest.fn(),
    dismissTransient: jest.fn(),
    setGuidesDisabled: jest.fn(),
    resetAllGuides: jest.fn(),
    markSeen: jest.fn((id: string) => {
      seen.add(id);
      ctx.persisted = { ...ctx.persisted, seenIds: [...seen] };
    }),
    registerTarget: jest.fn(entry => {
      registered.add(entry.id);
    }),
    unregisterTarget: jest.fn((id: string) => {
      registered.delete(id);
    }),
    hasTarget: (id: string) => registered.has(id),
    notifyTargetActivated: jest.fn(),
    remeasure: jest.fn(),
    registerPortalHost: jest.fn(),
    unregisterPortalHost: jest.fn(),
    activePortalHostId: null,
    tourState: { status: 'idle' } as unknown as SpotlightContextValue['tourState'],
  };
  jest.spyOn(SpotlightContextModule, 'useSpotlightOptional').mockReturnValue(ctx);
  return { ctx, seen, registered, triggered };
};

const makePost13Save = (over: Partial<AdventureSave> = {}): AdventureSave => ({
  ...createSaveBefore('1-4'),
  workshopUnlocked: true,
  coinsUnlocked: true,
  coins: 750,
  upgrades: {},
  weaponTuning: {},
  seenCoachMarks: [],
  ...over,
});

const makePre16RainbowSave = (over: Partial<AdventureSave> = {}): AdventureSave => ({
  ...createSaveBefore('1-6'),
  armory: ['blast-powder', 'snowball', 'magnet', 'life-vessel', 'prismatic-ray', 'rainbow-charm'],
  charms: ['blast-powder', 'snowball', 'magnet'],
  seenCoachMarks: [],
  ...over,
});

describe('Workshop Duplicate Tutorial Fix + Heavy Hitter & Tough Hide 2-Step Tour', () => {
  beforeEach(() => {
    jest.useFakeTimers();
  });
  afterEach(() => {
    act(() => {
      jest.clearAllTimers();
    });
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  it('registers both workshop:first-buyable (Heavy Hitter) and workshop:tough-hide (Tough Hide), keeps tough-hide mounted after buying Heavy Hitter, and suppresses adv_workshop_upgrades & adv_camp_hub on return visits', () => {
    const { ctx, seen, registered, triggered } = makeMockSpotlight();
    let save = makePost13Save({ coins: 750 });

    const onChange = (next: AdventureSave) => {
      save = next;
    };

    const view = render(wrap(<Camp save={save} forcedWorkshopTour onChange={onChange} onClose={noop} />));
    act(() => {
      jest.advanceTimersByTime(400);
    });

    // Step A: Forced hub spotlights Workshop and marks adv_camp_hub seen
    expect(triggered.map(t => t.id)).toEqual(['adv_camp_forced_hub']);
    expect(seen.has('adv_camp_hub')).toBe(true);

    // Step B: Entering Workshop triggers 2-step adv_camp_forced_workshop targeting Heavy Hitter + Tough Hide
    fireEvent.press(view.getByTestId('camp-tab-workshop'));
    act(() => {
      jest.advanceTimersByTime(400);
    });
    expect(triggered.map(t => t.id)).toEqual(['adv_camp_forced_hub', 'adv_camp_forced_workshop']);
    expect(seen.has('adv_workshop_upgrades')).toBe(true);
    expect(registered.has('workshop:first-buyable')).toBe(true);
    expect(registered.has('workshop:tough-hide')).toBe(true);

    // Step C: Player buys Heavy Hitter -> advances spotlight from step 0 -> step 1 (Tough Hide), tough-hide target stays mounted!
    fireEvent.press(view.getByTestId('camp-buy-upgrade-heavy_hitter'));
    expect(ctx.notifyTargetActivated).toHaveBeenCalledWith('workshop:first-buyable');
    expect(save.upgrades.heavy_hitter).toBe(1);
    expect(totalWorkshopSpend(save)).toBe(400);

    view.rerender(wrap(<Camp save={save} forcedWorkshopTour onChange={onChange} onClose={noop} />));
    expect(registered.has('workshop:tough-hide')).toBe(true);

    // Leaving Workshop and returning to Camp Hub + Workshop later NEVER re-fires "Spend your coins here"
    view.unmount();
    triggered.length = 0;

    const returnVisit = render(wrap(<Camp save={save} onChange={onChange} onClose={noop} />));
    act(() => {
      jest.advanceTimersByTime(400);
    });
    expect(triggered.map(t => t.id)).not.toContain('adv_camp_hub');
    expect(triggered.map(t => t.id)).not.toContain('adv_camp_forced_hub');

    fireEvent.press(returnVisit.getByTestId('camp-tab-workshop'));
    act(() => {
      jest.advanceTimersByTime(400);
    });
    expect(triggered.map(t => t.id)).not.toContain('adv_workshop_upgrades');
    expect(triggered.map(t => t.id)).not.toContain('adv_camp_forced_workshop');
    returnVisit.unmount();
  });

  it('suppresses adv_workshop_upgrades and adv_camp_hub permanently whenever totalWorkshopSpend > 0 even with empty spotlight seenIds', () => {
    const { triggered } = makeMockSpotlight({ seenIds: [] });
    const spentSave = buyUpgrade(makePost13Save({ coins: 750 }), 'heavy_hitter');
    expect(totalWorkshopSpend(spentSave)).toBeGreaterThan(0);

    const view = render(wrap(<Camp save={spentSave} forcedWorkshopTour onChange={noop} onClose={noop} />));
    act(() => {
      jest.advanceTimersByTime(400);
    });
    expect(triggered.map(t => t.id)).not.toContain('adv_camp_hub');
    expect(triggered.map(t => t.id)).not.toContain('adv_camp_forced_hub');

    fireEvent.press(view.getByTestId('camp-tab-workshop'));
    act(() => {
      jest.advanceTimersByTime(400);
    });
    expect(triggered.map(t => t.id)).not.toContain('adv_workshop_upgrades');
    expect(triggered.map(t => t.id)).not.toContain('adv_camp_forced_workshop');
    view.unmount();
  });

  it('suppresses adv_workshop_upgrades if adv_camp_forced_workshop was already seen even if player later refunded to 0 spend', () => {
    const { triggered } = makeMockSpotlight({ seenIds: ['adv_camp_forced_workshop'] });
    const refundedSave = makePost13Save({ coins: 750, upgrades: {}, weaponTuning: {} });
    const view = render(wrap(<Camp save={refundedSave} initialTab="workshop" onChange={noop} onClose={noop} />));
    act(() => {
      jest.advanceTimersByTime(400);
    });
    expect(triggered.map(t => t.id)).not.toContain('adv_workshop_upgrades');
    view.unmount();
  });

  it('uses generic first-upgrade copy and disables duplicate tough-hide target when only Tough Hide (350 coins) is affordable', () => {
    const { ctx, registered, triggered } = makeMockSpotlight();
    const save = makePost13Save({ coins: 350 });
    const view = render(wrap(<Camp save={save} initialTab="workshop" forcedWorkshopTour onChange={noop} onClose={noop} />));
    act(() => {
      jest.advanceTimersByTime(400);
    });
    const call = triggered.find(t => t.id === 'adv_camp_forced_workshop');
    expect(call?.opts?.titleOverride).toBe('Grab Your First Upgrade!');
    expect(registered.has('workshop:first-buyable')).toBe(true);
    expect(registered.has('workshop:tough-hide')).toBe(false);

    // Buying Tough Hide while adv_camp_forced_workshop is active dismisses cleanly rather than pointing to Tough Hide twice
    ctx.session = { tour: { id: 'adv_camp_forced_workshop' } } as SpotlightContextValue['session'];
    fireEvent.press(view.getByTestId('camp-buy-upgrade-tough_hide'));
    expect(ctx.dismissTransient).toHaveBeenCalledWith('adv_camp_forced_workshop');
    view.unmount();
  });

  it('does not re-trigger adv_camp_forced_workshop after Skip on the same mount and suppresses tutorials after weapon tuning', () => {
    const { seen, triggered } = makeMockSpotlight();
    let save = makePost13Save({ coins: 750, armory: ['blast-powder'], charms: ['blast-powder'] });
    const onChange = (next: AdventureSave) => {
      save = next;
    };

    const view = render(wrap(<Camp save={save} initialTab="workshop" forcedWorkshopTour onChange={onChange} onClose={noop} />));
    act(() => {
      jest.advanceTimersByTime(400);
    });
    expect(triggered.filter(t => t.id === 'adv_camp_forced_workshop')).toHaveLength(1);

    // Rerendering after Skip (seenIds changed, spend still 0) must NEVER re-trigger adv_camp_forced_workshop
    view.rerender(wrap(<Camp save={save} initialTab="workshop" forcedWorkshopTour onChange={onChange} onClose={noop} />));
    act(() => {
      jest.advanceTimersByTime(400);
    });
    expect(triggered.filter(t => t.id === 'adv_camp_forced_workshop')).toHaveLength(1);
    view.unmount();

    // Buying a Weapon Tuning upgrade also suppresses adv_workshop_upgrades & adv_camp_hub permanently
    const fresh = makeMockSpotlight({ seenIds: [] });
    let tuneSave = makePost13Save({ coins: 750, armory: ['blast-powder'], charms: ['blast-powder'] });
    const tuneView = render(
      wrap(
        <Camp
          save={tuneSave}
          initialTab="workshop"
          onChange={next => {
            tuneSave = next;
          }}
          onClose={noop}
        />
      )
    );
    fireEvent.press(tuneView.getByTestId('camp-tune-blast-powder-explosionDamage'));
    expect(totalWorkshopSpend(tuneSave)).toBeGreaterThan(0);
    expect(fresh.seen.has('adv_workshop_upgrades')).toBe(true);
    expect(fresh.seen.has('adv_camp_hub')).toBe(true);
    tuneView.unmount();
    expect(seen.has('adv_workshop_upgrades')).toBe(true);
  });

  it('never fires AdventureMap forced Camp tour or routes via forcedWorkshopTour once totalWorkshopSpend > 0', () => {
    const { triggered } = makeMockSpotlight({ seenIds: ['adv_map_intro'] });
    const spentSave = buyUpgrade(makePost13Save({ coins: 750 }), 'heavy_hitter');
    const onOpenCamp = jest.fn();
    const onOpenCampFromForcedTour = jest.fn();
    const onForcedShown = jest.fn();

    const view = render(
      wrap(
        <AdventureMap
          save={spentSave}
          onSelectLevel={noop}
          onOpenCamp={onOpenCamp}
          onOpenCampFromForcedTour={onOpenCampFromForcedTour}
          onForcedCampTourShown={onForcedShown}
          onOpenGuide={noop}
          onExit={noop}
        />
      )
    );
    act(() => {
      jest.advanceTimersByTime(450);
    });
    expect(triggered.map(t => t.id)).not.toContain('adv_camp_forced_map');
    expect(triggered.map(t => t.id)).not.toContain('adv_camp_forced_reforce');
    expect(onForcedShown).not.toHaveBeenCalled();

    fireEvent.press(view.getByTestId('map-dock-camp'));
    expect(onOpenCampFromForcedTour).not.toHaveBeenCalled();
    expect(onOpenCamp).toHaveBeenCalledTimes(1);
    expect(campTourCoachKeyFor(spentSave)).toMatch(/^camp_tour_forced_at:/);
    view.unmount();
  });
});

describe('Pre-1-6 Rainbow Hunt Weapon-Belt Swap Coach & Player Swap Tracking', () => {
  beforeEach(() => {
    jest.useFakeTimers();
  });
  afterEach(() => {
    act(() => {
      jest.clearAllTimers();
    });
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  it('triggers adv_preview_rainbow_swap on 1-6 when Rainbow Charm is owned, unequipped, and player has never swapped, and 1-tap equips it onto the belt', () => {
    const { ctx, seen, registered, triggered } = makeMockSpotlight({ seenIds: ['adv_level_preview'] });
    let save = makePre16RainbowSave();
    const lvl16 = getLevel('1-6');
    expect(shouldShowRainbowSwapCoach(lvl16, save)).toBe(true);

    const onApplyLoadout = jest.fn((next: AdventureSave) => {
      save = next;
    });
    const view = render(
      wrap(
        <LevelPreview
          level={lvl16}
          save={save}
          onClose={noop}
          onPlay={noop}
          onSelectFighter={noop}
          onSelectCharm={noop}
          onApplyLoadout={onApplyLoadout}
          onShowMechanic={noop}
        />
      )
    );

    expect(view.getByTestId('preview-rainbow-swap-coach')).toBeTruthy();
    expect(registered.has('preview:rainbow-swap')).toBe(true);

    act(() => {
      jest.advanceTimersByTime(400);
    });
    expect(triggered.map(t => t.id)).toContain('adv_preview_rainbow_swap');

    // 1-tap "Equip Rainbow Charm" swaps it onto the belt, records PLAYER_SWAPPED_BELT_COACH_KEY, notifies spotlight, and opens Belt tab
    fireEvent.press(view.getByTestId('preview-equip-rainbow-charm'));
    expect(onApplyLoadout).toHaveBeenCalledTimes(1);
    expect(equippedCharms(save)).toContain('rainbow-charm');
    expect(save.seenCoachMarks).toContain(PLAYER_SWAPPED_BELT_COACH_KEY);
    expect(ctx.notifyTargetActivated).toHaveBeenCalledWith('preview:rainbow-swap');
    expect(seen.has('adv_preview_rainbow_swap')).toBe(true);
    expect(view.getByTestId('preview-loadout-pane')).toBeTruthy();

    // After rerender with updated save, coach card is gone cleanly
    view.rerender(
      wrap(
        <LevelPreview
          level={lvl16}
          save={save}
          onClose={noop}
          onPlay={noop}
          onSelectFighter={noop}
          onSelectCharm={noop}
          onApplyLoadout={onApplyLoadout}
          onShowMechanic={noop}
        />
      )
    );
    expect(view.queryByTestId('preview-rainbow-swap-coach')).toBeNull();
    view.unmount();
  });

  it('skips adv_preview_rainbow_swap completely if player already swapped weapons on their own, already equipped Rainbow Charm, does not own it, or already cleared 1-6', () => {
    const lvl16 = getLevel('1-6');
    const lvl15 = getLevel('1-5');
    const base = makePre16RainbowSave();

    const skipCases: [string, ReturnType<typeof getLevel>, AdventureSave][] = [
      ['already swapped manually', lvl16, markCoachMarkSeen(base, PLAYER_SWAPPED_BELT_COACH_KEY)],
      ['already equipped rainbow-charm', lvl16, { ...base, charms: ['blast-powder', 'snowball', 'rainbow-charm'] }],
      ['does not own rainbow-charm', lvl16, { ...base, armory: ['blast-powder', 'snowball', 'magnet'] }],
      ['already cleared 1-6', lvl16, { ...base, clearedLevels: [...(base.clearedLevels ?? []), '1-6'] }],
      ['different level (1-5)', lvl15, base],
    ];

    for (const [, lvl, save] of skipCases) {
      expect(shouldShowRainbowSwapCoach(lvl, save)).toBe(false);
      const { triggered, registered } = makeMockSpotlight({ seenIds: ['adv_level_preview'] });
      const view = render(
        wrap(
          <LevelPreview
            level={lvl}
            save={save}
            onClose={noop}
            onPlay={noop}
            onSelectFighter={noop}
            onSelectCharm={noop}
            onShowMechanic={noop}
          />
        )
      );
      act(() => {
        jest.advanceTimersByTime(450);
      });
      expect(view.queryByTestId('preview-rainbow-swap-coach')).toBeNull();
      expect(registered.has('preview:rainbow-swap')).toBe(false);
      expect(triggered.map(t => t.id)).not.toContain('adv_preview_rainbow_swap');
      view.unmount();
      jest.restoreAllMocks();
    }
  });

  it('persists PLAYER_SWAPPED_BELT_COACH_KEY when swapping a weapon in Camp Armory or LevelPreview', () => {
    let campSave = makePre16RainbowSave();
    const campView = render(
      wrap(
        <Camp
          save={campSave}
          initialTab="armory"
          onChange={next => {
            campSave = next;
          }}
          onClose={noop}
        />
      )
    );
    // Focus an unequipped weapon (rainbow-charm) while belt is full and swap into slot 2
    fireEvent.press(campView.getByTestId('camp-armory-rainbow-charm'));
    fireEvent.press(campView.getByTestId('camp-swap-slot-2'));
    expect(equippedCharms(campSave)).toContain('rainbow-charm');
    expect(campSave.seenCoachMarks).toContain(PLAYER_SWAPPED_BELT_COACH_KEY);
    campView.unmount();

    // Same in LevelPreview swap-into-slot
    let previewSave = makePre16RainbowSave();
    const previewView = render(
      wrap(
        <LevelPreview
          level={getLevel('1-5')}
          save={previewSave}
          initialTab="loadout"
          onClose={noop}
          onPlay={noop}
          onSelectFighter={noop}
          onSelectCharm={noop}
          onApplyLoadout={next => {
            previewSave = next;
          }}
          onShowMechanic={noop}
        />
      )
    );
    fireEvent.press(previewView.getByTestId('charm-rainbow-charm'));
    fireEvent.press(previewView.getByTestId('preview-swap-slot-2'));
    expect(equippedCharms(previewSave)).toContain('rainbow-charm');
    expect(previewSave.seenCoachMarks).toContain(PLAYER_SWAPPED_BELT_COACH_KEY);
    previewView.unmount();
  });

  it('Open Belt button on 1-6 Rainbow Swap coach dismisses spotlight and jumps to Belt tab focused on Rainbow Charm', () => {
    const { ctx, seen } = makeMockSpotlight({ seenIds: ['adv_level_preview'] });
    const save = makePre16RainbowSave();
    const view = render(
      wrap(
        <LevelPreview
          level={getLevel('1-6')}
          save={save}
          onClose={noop}
          onPlay={noop}
          onSelectFighter={noop}
          onSelectCharm={noop}
          onShowMechanic={noop}
        />
      )
    );
    fireEvent.press(view.getByTestId('preview-open-belt-rainbow'));
    expect(ctx.notifyTargetActivated).toHaveBeenCalledWith('preview:rainbow-swap');
    expect(seen.has('adv_preview_rainbow_swap')).toBe(true);
    expect(view.getByTestId('preview-loadout-pane')).toBeTruthy();
    expect(view.getByTestId('weapon-explainer-rainbow-charm')).toBeTruthy();
    view.unmount();
  });

  it('AdventureMode wires PLAYER_SWAPPED_BELT_COACH_KEY when equipping a weapon inside LevelPreview', () => {
    const startSave: AdventureSave = {
      ...makePre16RainbowSave(),
      charms: ['blast-powder', 'snowball'],
      seenMechanics: [...createSaveBefore('1-6').seenMechanics, 'rainbow'],
    };
    const view = render(wrap(<AdventureMode initialSave={startSave} coldOpen={false} onExit={noop} />));
    // Open 1-6 preview from map Play button (1-6 is frontier)
    fireEvent.press(view.getByTestId('map-play-next'));
    expect(view.getByTestId('preview-rainbow-swap-coach')).toBeTruthy();

    // Tapping Equip Rainbow Charm fills slot 3 and dismisses the coach cleanly inside AdventureMode
    fireEvent.press(view.getByTestId('preview-equip-rainbow-charm'));
    expect(view.queryByTestId('preview-rainbow-swap-coach')).toBeNull();
    view.unmount();
  });
});
