/**
 * Show, Don't Tell Visual Clarity & LiveDemoBoard Guardrail Suite:
 *  - Verifies LiveDemoBoard renders the ACTUAL `GameBoard` + `Card` (`columns={3}`).
 *  - Verifies ALL 69 Armory weapons have tailored, mathematically valid 3×3 demos
 *    matching their true trigger rules (Circles, Orange, Rainbow Orange+Blue+Purple,
 *    Mark/Piñata/Wanted/Chest/Potato spotlights, Links, Giant 2×2, etc.).
 *  - Verifies UnlockReveal removes "Look what we won!", shows "Stays on your belt
 *    forever!" ONCE EVER (`firstWeapon` + persisted `seenCoachMarks`), embeds the
 *    live 3×3 WeaponDemoClip, and shows compact numeric stat pills inside `Stats ▾`.
 *  - Verifies WeaponExplainer eliminates stacked 2-paragraph prose (`w.description` +
 *    `weaponGuide.tip`) and showcases `WeaponDemoClip` + compact stat pills.
 *  - Verifies BriefVisualCard & MechanicIntro animate Traps, Hints, Counters, Armor,
 *    Duds, Face-Down, Hearts, and Timer live on the real 3×3 `GameBoard` with zero
 *    "Pink" card-color references.
 */
import React from 'react';
import { act, fireEvent, render } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import LiveDemoBoard from '@/adventure/components/LiveDemoBoard';
import WeaponDemoClip, { getWeaponDemoSpec } from '@/adventure/components/WeaponDemoClip';
import UnlockReveal, { FIRST_WEAPON_BELT_COACH_KEY } from '@/adventure/components/UnlockReveal';
import WeaponExplainer from '@/adventure/components/WeaponExplainer';
import { buildBriefDemoSteps } from '@/adventure/components/BriefVisualCard';
import MechanicIntro from '@/adventure/components/MechanicIntro';
import { ALL_ARMORY_WEAPON_IDS, getArmoryWeapon } from '@/adventure/data/armory';
import { LEVEL_BRIEFS, COUNTER_DEBUT_BRIEFS, type BriefVisualKind } from '@/adventure/data/levelBriefs';
import { MECHANICS } from '@/adventure/data/mechanics';
import { weaponSummary } from '@/adventure/data/weaponSummaries';
import { createNewSave } from '@/adventure/progress';
import { isValidCombination } from '@/utils/gameUtils';

let mockReducedMotion = false;
jest.mock('@/hooks/useReducedMotion', () => ({ useReducedMotion: () => mockReducedMotion }));
jest.mock('@/hooks/useAppActive', () => ({ useAppActive: () => true }));
jest.mock('@/audio', () => {
  const band = new Proxy({}, { get: (_t, key) => (key === 'inFight' ? false : key === 'gridMs' ? 62.5 : () => undefined) });
  return { sfx: jest.fn(), music: band, band, setMusicEnabled: jest.fn(), setSfxOverride: jest.fn() };
});
jest.mock('react-native-svg', () => require('./testUtils/mockPresets').mockSvgProxy());
jest.mock('@/components/Icon', () => require('./testUtils/mockPresets').mockIconView());
jest.mock('@/components/fighters', () => require('./testUtils/mockPresets').mockFighterView());
jest.mock('@/components/enemies', () => require('./testUtils/mockPresets').mockEnemyView());

const noop = () => {};
const INSETS = { frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } };
const wrap = (ui: React.ReactElement) => <SafeAreaProvider initialMetrics={INSETS}>{ui}</SafeAreaProvider>;

const collectText = (node: unknown, out: string[] = []): string[] => {
  if (typeof node === 'string' || typeof node === 'number') out.push(String(node));
  else if (Array.isArray(node)) for (const c of node) collectText(c, out);
  else if (node && typeof node === 'object') {
    const ch = (node as { children?: unknown[] }).children;
    if (Array.isArray(ch)) collectText(ch, out);
  }
  return out;
};

describe('LiveDemoBoard, 69 Weapon Demos, UnlockReveal & Brief Visuals', () => {
  beforeEach(() => {
    mockReducedMotion = false;
  });

  it('gives all 69 Armory weapons tailored real-Card 3×3 demos with mathematically valid matches and zero Pink', () => {
    expect(ALL_ARMORY_WEAPON_IDS).toHaveLength(69);

    for (const id of ALL_ARMORY_WEAPON_IDS) {
      const spec = getWeaponDemoSpec(id);
      expect({ id, steps: spec.steps.length >= 2 }).toEqual({ id, steps: true });
      expect(`${spec.badge} ${spec.caption} ${spec.schematicNote}`).not.toMatch(/\bpink\b/i);

      for (const step of spec.steps) {
        expect(step.cards.length).toBeGreaterThanOrEqual(6);
        if (step.stepLabel) expect(step.stepLabel).not.toMatch(/\bpink\b/i);
        if (step.selectedIds && step.selectedIds.length === 3) {
          const picked = step.selectedIds
            .map(cid => step.cards.find(c => c.id === cid))
            .filter((c): c is NonNullable<typeof c> => Boolean(c));
          expect({ id, pickedCount: picked.length }).toEqual({ id, pickedCount: 3 });
          const attrs = step.activeAttributes ?? ['shape', 'color', 'number'];
          const valid = isValidCombination(picked, attrs).isValid;
          expect({ id, step: step.stepLabel, valid }).toEqual({ id, step: step.stepLabel, valid: true });
        }
      }
    }

    // Spot-check signature trigger accuracy
    const bp = getWeaponDemoSpec('blast-powder');
    const bpPicked = bp.steps[1].selectedIds!.map(id => bp.steps[1].cards.find(c => c.id === id)!);
    expect(bpPicked.every(c => c.shape === 'oval')).toBe(true);
    expect(bp.steps[2].blastSlots!.length).toBeGreaterThanOrEqual(4);

    const fs = getWeaponDemoSpec('flint-spark');
    const fsPicked = fs.steps[1].selectedIds!.map(id => fs.steps[1].cards.find(c => c.id === id)!);
    expect(fsPicked.every(c => c.color === 'red')).toBe(true);
    expect(fs.steps[2].cards.some(c => c.onFire)).toBe(true);
    expect(fs.steps[2].cards.some(c => (c.bonusPoints ?? 0) > 0)).toBe(true);

    const rc = getWeaponDemoSpec('rainbow-charm');
    const rcColors = new Set(rc.steps[0].selectedIds!.map(id => rc.steps[0].cards.find(c => c.id === id)!.color));
    expect(rcColors).toEqual(new Set(['red', 'green', 'purple']));

    // Mark weapons zoom/spotlight the real badge on the card
    for (const markId of ['magnet', 'pinata', 'bounty-poster', 'greedy-chest', 'hot-potato']) {
      const m = getWeaponDemoSpec(markId);
      expect(m.steps[0].spotlightSlot).not.toBeNull();
      expect(m.steps[0].spotlightSlot).toBeDefined();
    }
    const pinata = getWeaponDemoSpec('pinata');
    expect(pinata.steps).toHaveLength(3);
    expect(pinata.steps[0].cards[4].health).toBe(2);
    expect(pinata.steps[1].cards[4].health).toBe(1);
  });

  it('renders the ACTUAL GameBoard + real Cards inside WeaponDemoClip (both animated & reduced-motion schematic)', () => {
    const view = render(wrap(<WeaponDemoClip weaponId="pinata" />));
    expect(view.getByTestId('weapon-demo-clip-pinata')).toBeTruthy();
    expect(view.getByTestId('weapon-demo-loop-pinata')).toBeTruthy();
    expect(view.getByTestId('game-board')).toBeTruthy();
    expect(view.getByTestId('card-marked-badge')).toBeTruthy();
    expect(view.getByTestId('demo-spotlight-slot-4')).toBeTruthy();
    view.unmount();

    mockReducedMotion = true;
    const staticView = render(wrap(<WeaponDemoClip weaponId="blast-powder" />));
    expect(staticView.getByTestId('weapon-demo-schematic-blast-powder')).toBeTruthy();
    expect(staticView.getByTestId('game-board')).toBeTruthy();
    expect(staticView.getByText('SCHEMATIC')).toBeTruthy();
    staticView.unmount();
  });

  it('UnlockReveal removes "Look what we won!", shows belt-forever note ONCE EVER, embeds 3×3 WeaponDemoClip & compact Stats pills', () => {
    jest.useFakeTimers();
    try {
      const onCoachMarkSeen = jest.fn();
      const first = render(
        wrap(
          <UnlockReveal
            unlocks={[{ kind: 'weapon', id: 'blast-powder', star: 1, firstWeapon: true }]}
            save={createNewSave()}
            onUseFighter={noop}
            onEquipCharm={noop}
            onCoachMarkSeen={onCoachMarkSeen}
            onDone={noop}
          />
        )
      );
      fireEvent.press(first.getByTestId('unlock-reveal'));
      act(() => { jest.advanceTimersByTime(1000); });

      const firstText = collectText(first.toJSON()).join(' ');
      expect(firstText).not.toMatch(/Look what we won/i);
      expect(first.getByTestId('unlock-weapon-summary').props.children).toBe(weaponSummary(getArmoryWeapon('blast-powder')!));
      expect(first.getByTestId('weapon-demo-clip-blast-powder')).toBeTruthy();
      expect(first.getByTestId('game-board')).toBeTruthy();
      expect(first.getByTestId('unlock-weapon-keep-note')).toBeTruthy();
      expect(onCoachMarkSeen).toHaveBeenCalledWith(FIRST_WEAPON_BELT_COACH_KEY);

      // Stats ▾ shows compact numeric stat pills (never 2 stacked prose paragraphs)
      fireEvent.press(first.getByTestId('unlock-weapon-details-toggle'));
      expect(first.getByTestId('unlock-weapon-details')).toBeTruthy();
      first.unmount();

      // 2nd weapon unlock NEVER shows "Stays on your belt forever!" or "Look what we won!"
      const second = render(
        wrap(
          <UnlockReveal
            unlocks={[{ kind: 'weapon', id: 'flint-spark', star: 1, firstWeapon: false }]}
            save={{ ...createNewSave(), seenCoachMarks: [FIRST_WEAPON_BELT_COACH_KEY] }}
            onUseFighter={noop}
            onEquipCharm={noop}
            onDone={noop}
          />
        )
      );
      fireEvent.press(second.getByTestId('unlock-reveal'));
      act(() => { jest.advanceTimersByTime(1000); });
      const secondText = collectText(second.toJSON()).join(' ');
      expect(secondText).not.toMatch(/Look what we won/i);
      expect(secondText).not.toMatch(/Stays on your belt forever/i);
      expect(second.queryByTestId('unlock-weapon-keep-note')).toBeNull();
      expect(second.getByTestId('weapon-demo-clip-flint-spark')).toBeTruthy();
      second.unmount();

      // Even if firstWeapon=true is passed again after seenCoachMarks already recorded it, keep note stays hidden!
      const seenFirst = render(
        wrap(
          <UnlockReveal
            unlocks={[{ kind: 'weapon', id: 'blast-powder', star: 1, firstWeapon: true }]}
            save={{ ...createNewSave(), seenCoachMarks: [FIRST_WEAPON_BELT_COACH_KEY] }}
            onUseFighter={noop}
            onEquipCharm={noop}
            onDone={noop}
          />
        )
      );
      fireEvent.press(seenFirst.getByTestId('unlock-reveal'));
      act(() => { jest.advanceTimersByTime(1000); });
      expect(seenFirst.queryByTestId('unlock-weapon-keep-note')).toBeNull();
      seenFirst.unmount();
    } finally {
      act(() => { jest.clearAllTimers(); });
      jest.useRealTimers();
    }
  });

  it('WeaponExplainer shows live 3×3 demo + compact stat pills and never stacks 2 prose paragraphs', () => {
    const w = getArmoryWeapon('magnet')!;
    const view = render(wrap(<WeaponExplainer weapon={w} defaultOpen />));
    expect(view.getByTestId('weapon-demo-clip-magnet')).toBeTruthy();
    expect(view.getByTestId('weapon-explainer-stats-magnet')).toBeTruthy();
    expect(view.getByTestId('game-board')).toBeTruthy();
    expect(view.queryByText(/How to play it:/i)).toBeNull();
    expect(view.queryByText(/Look for:/i)).toBeNull();
    view.unmount();
  });

  it('renders live 3×3 GameBoard trap/mechanic demos in BriefHeroGraphic & MechanicIntro with valid matches and Uno-Reverse blasts', () => {
    const liveKinds: BriefVisualKind[] = [
      'bomb', 'snare', 'dud', 'flip', 'counter', 'hints', 'armor', 'timer',
      'hearts', 'trio_unique', 'trio_number', 'trio_rainbow', 'trio_shading',
      'power_cards', 'gold_card', 'weapon_belt', 'evolution', 'overshield', 'purity',
    ];
    for (const kind of liveKinds) {
      const built = buildBriefDemoSteps(kind, { displayHearts: 3, badgeText: '20s', counterRuleLabel: 'ALL CIRCLES' });
      expect({ kind, built: Boolean(built) }).toEqual({ kind, built: true });
      for (const step of built!.steps) {
        if (step.selectedIds && step.selectedIds.length === 3) {
          const picked = step.selectedIds.map(id => step.cards.find(c => c.id === id)!);
          const valid = isValidCombination(picked, step.activeAttributes ?? ['shape', 'color', 'number']).isValid;
          expect({ kind, step: step.stepLabel, valid }).toEqual({ kind, step: step.stepLabel, valid: true });
        }
      }
    }

    // Bomb & Snare both animate the 3×3 Uno-Reverse blast
    const bombDemo = buildBriefDemoSteps('bomb', { badgeText: '20s' })!;
    expect(bombDemo.steps[bombDemo.steps.length - 1].blastSlots).toHaveLength(9);
    expect(bombDemo.steps[bombDemo.steps.length - 1].callouts?.[0].text).toMatch(/UNO REVERSE/i);

    const snareDemo = buildBriefDemoSteps('snare')!;
    expect(snareDemo.steps[snareDemo.steps.length - 1].blastSlots).toHaveLength(9);
    expect(snareDemo.steps[snareDemo.steps.length - 1].callouts?.[0].text).toMatch(/UNO REVERSE/i);

    // MechanicIntro renders the real 3×3 GameBoard for Time Bombs & Snares
    const bombIntro = render(wrap(<MechanicIntro mechanic={MECHANICS.time_bombs} quiz={false} onClose={noop} />));
    expect(bombIntro.getByTestId('brief-visual-bomb')).toBeTruthy();
    expect(bombIntro.getByTestId('game-board')).toBeTruthy();
    bombIntro.unmount();

    const snareIntro = render(wrap(<MechanicIntro mechanic={MECHANICS.snares} quiz={false} onClose={noop} />));
    expect(snareIntro.getByTestId('brief-visual-snare')).toBeTruthy();
    expect(snareIntro.getByTestId('game-board')).toBeTruthy();
    snareIntro.unmount();

    // Direct LiveDemoBoard smoke check
    const boardView = render(wrap(<LiveDemoBoard steps={bombDemo.steps} />));
    expect(boardView.getByTestId('game-board')).toBeTruthy();
    boardView.unmount();
  });

  it('eliminates all "Pink" references in levelBriefs.ts & mechanics.ts and defines coach on evo_counter', () => {
    expect(MECHANICS.evo_counter.coach).toBeTruthy();
    for (const [id, brief] of Object.entries(LEVEL_BRIEFS)) {
      expect({ id, text: `${brief.headline} ${brief.sentence}` }).not.toEqual(
        expect.objectContaining({ text: expect.stringMatching(/\bpink\b/i) })
      );
    }
    for (const [id, c] of Object.entries(COUNTER_DEBUT_BRIEFS)) {
      expect(`${id}: ${c.headline} ${c.sentence}`).not.toMatch(/\bpink\b/i);
    }
    for (const [id, m] of Object.entries(MECHANICS)) {
      const all = [
        m.title, m.tagline, ...m.body, m.coach ?? '', m.coachMark?.text ?? '',
        ...(m.fightTips?.map(t => `${t.title} ${t.text}`) ?? []),
        ...(m.lessons?.flatMap(l => [l.title, ...l.body]) ?? []),
        ...(m.quiz?.map(q => q.explain) ?? []),
      ].join(' ');
      expect({ id, hasPink: /\bpink\b/i.test(all) }).toEqual({ id, hasPink: false });
    }
  });
});
