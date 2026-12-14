import React from 'react';
import { fireEvent, render } from '@testing-library/react-native';
import { BriefVisualCard } from '@/adventure/components/BriefVisualCard';
import LevelPreview from '@/adventure/components/LevelPreview';
import MechanicIntro from '@/adventure/components/MechanicIntro';
import { LEVELS, MAIN_LEVELS, PRACTICE_LEVELS, getLevel } from '@/adventure/data/levels';
import {
  COUNTER_DEBUT_BRIEFS,
  LEVEL_BRIEFS,
  MECHANIC_VISUAL_DEFAULTS,
} from '@/adventure/data/levelBriefs';
import { MECHANICS } from '@/adventure/data/mechanics';
import { createMaxedSave, createNewSave, createSaveBefore } from '@/adventure/progress';
import type { AdventureSave } from '@/adventure/types';

const noop = () => {};
const wrap = (ui: React.ReactElement) => require('./testUtils/mockPresets').wrapSafeArea(ui);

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

/** Count terminal sentence boundaries, ignoring titles like "Dr." and decimal numbers. */
const countSentences = (text: string): number => {
  const cleaned = text.trim().replace(/\bDr\./g, 'Dr').replace(/\d+\.\d+/g, '0');
  const splits = cleaned.split(/[.!?]+\s+(?=[A-Z0-9])/);
  return splits.length;
};

describe('Pre-Battle Level Briefs, Authentic Visuals & Aligned "See details"', () => {
  describe('1. Coverage, 1-Sentence Craft & Zero Boilerplate Repetition', () => {
    const allLevels = [...LEVELS, ...PRACTICE_LEVELS];

    it('provides a bespoke brief in LEVEL_BRIEFS for 100% of campaign and practice levels with no orphan keys', () => {
      for (const level of allLevels) {
        expect(LEVEL_BRIEFS[level.id]).toBeDefined();
        expect(MECHANICS[level.introduces]).toBeDefined();
        expect(MECHANIC_VISUAL_DEFAULTS[level.introduces]).toBeDefined();
      }
      const validIds = new Set(allLevels.map(l => l.id));
      for (const id of Object.keys(LEVEL_BRIEFS)) {
        expect(validIds.has(id)).toBe(true);
      }
    });

    it('keeps every brief to 1 crisp, unique plain-English sentence free of generic boilerplate or jargon', () => {
      const seenSentences = new Set<string>();
      const bannedTemplates: RegExp[] = [
        /defeat .+ before the .+ clock/i,
        /defeat .+ in \d+\s*seconds/i,
        /before the \d+s? clock runs out/i,
        /make sure to hit the counter/i,
        /watch .+'s counter bar/i,
        /^watch out for\b/i,
        /let's go!/i,
        /\b[23]×\s*HP\b/i,
        /\b(DPS|DPM|RNG|proc|procs)\b/i,
      ];

      for (const level of allLevels) {
        const brief = LEVEL_BRIEFS[level.id];
        expect(brief.headline.trim().length).toBeGreaterThan(2);
        expect(brief.sentence.trim().length).toBeGreaterThan(24);
        expect(brief.sentence.trim().length).toBeLessThanOrEqual(170);
        expect(countSentences(brief.sentence)).toBe(1);
        expect(seenSentences.has(brief.sentence)).toBe(false);
        seenSentences.add(brief.sentence);

        for (const pattern of bannedTemplates) {
          expect(brief.sentence).not.toMatch(pattern);
        }
      }
    });

    it('varies sentence openings across consecutive main-path levels so Worlds 1–5 never feel formulaic', () => {
      const openingWord = (s: string) => s.trim().split(/\s+/)[0].toLowerCase().replace(/[^a-z0-9]/g, '');
      for (let i = 1; i < MAIN_LEVELS.length; i++) {
        const prev = LEVEL_BRIEFS[MAIN_LEVELS[i - 1].id];
        const curr = LEVEL_BRIEFS[MAIN_LEVELS[i].id];
        expect(openingWord(curr.sentence)).not.toBe(openingWord(prev.sentence));
      }
    });

    it('restricts Counter mentions exclusively to Counter debuts (1-6, 2-4) and Axolotl Tidal Counter (3-5P)', () => {
      expect(Object.keys(COUNTER_DEBUT_BRIEFS).sort()).toEqual(['1-6', '2-4']);
      expect(COUNTER_DEBUT_BRIEFS['1-6'].mechanicId).toBe('set_parry');
      expect(COUNTER_DEBUT_BRIEFS['2-4'].mechanicId).toBe('counter_parry');

      const counterAllowed = new Set(['1-6', '2-4', '3-5P']);
      for (const level of allLevels) {
        if (counterAllowed.has(level.id)) continue;
        const brief = LEVEL_BRIEFS[level.id];
        expect(brief.sentence).not.toMatch(/\bcounter(s|ing)?\b|\bparry\b/i);
        expect(brief.visual).not.toBe('counter');
      }
    });

    it('matches exact engine numbers from levels.ts and enemy definitions', () => {
      expect(LEVEL_BRIEFS['1-9'].sentence).toContain(`${getLevel('1-9').rules.hazards!.timeBombs!.seconds}-second`);
      expect(LEVEL_BRIEFS['1-10'].sentence).toContain(`${getLevel('1-10').rules.hazards!.timeBombs!.seconds}-second`);
      expect(LEVEL_BRIEFS['2-4'].sentence).toContain(`${getLevel('2-4').rules.startingHints}`);
      expect(LEVEL_BRIEFS['2-10'].sentence).toContain('10-second');
      expect(LEVEL_BRIEFS['3-9'].sentence).toContain('5 seconds');
      expect(LEVEL_BRIEFS['4-6'].sentence).toContain('15-second');
      expect(LEVEL_BRIEFS['4-7'].badgeText).toBe('60s');
      expect(LEVEL_BRIEFS['5-1'].sentence).toContain('18 seconds');
      expect(LEVEL_BRIEFS['5-1'].sentence).toContain('12-second');
    });
  });

  describe('2. Authentic In-Game Visuals on Brief Tab & Counter Debuts', () => {
    const cases: readonly [string, string][] = [
      ['1-1', 'brief-visual-trio-unique'],
      ['1-2', 'brief-visual-hearts'],
      ['1-4', 'brief-visual-weapon-belt'],
      ['1-5', 'brief-visual-trio-number'],
      ['1-6', 'brief-visual-trio-rainbow'],
      ['1-8', 'brief-visual-gold-card'],
      ['1-9', 'brief-visual-bomb'],
      ['1-10', 'brief-visual-armor'],
      ['2-1', 'brief-visual-timer'],
      ['2-2', 'brief-visual-evolution'],
      ['2-3', 'brief-visual-snare'],
      ['2-4', 'brief-visual-hints'],
      ['2-5', 'brief-visual-power'],
      ['2-6', 'brief-visual-dud'],
      ['2-7', 'brief-visual-flip'],
      ['2-8', 'brief-visual-overshield'],
      ['2-10', 'brief-visual-bomb'],
      ['3-1', 'brief-visual-trio-shading'],
      ['3-3', 'brief-visual-waves'],
      ['4-6', 'brief-visual-bomb'],
      ['4-7', 'brief-visual-shuffle'],
      ['5-1', 'brief-visual-tentacle-lock'],
      ['5-5', 'brief-visual-boss'],
      ['5-5B', 'brief-visual-boss'],
      ['5-5C', 'brief-visual-boss'],
      ['3-5P', 'brief-visual-counter'],
    ];

    it.each(cases)('renders %s with authentic visual %s and aligned "See details" action', (levelId, expectedVisualTestId) => {
      const level = getLevel(levelId);
      const onShowMechanic = jest.fn();
      const save: AdventureSave = levelId === '1-1' ? createNewSave() : createMaxedSave();
      const view = render(
        wrap(
          <LevelPreview
            level={level}
            save={save}
            onClose={noop}
            onPlay={noop}
            onSelectFighter={noop}
            onSelectCharm={noop}
            onShowMechanic={onShowMechanic}
          />
        )
      );

      // Bespoke sentence always appears — even on a maxed save where `isNew` is false!
      expect(view.getByText(LEVEL_BRIEFS[levelId].sentence)).toBeTruthy();
      expect(view.getByTestId(expectedVisualTestId)).toBeTruthy();

      const moreBtn = view.getByTestId('preview-lesson-more');
      expect(collectText(moreBtn).join(' ')).toContain('See details');
      fireEvent.press(moreBtn);
      expect(onShowMechanic).toHaveBeenCalledWith(level.introduces);
      view.unmount();
    });

    it('renders authentic miniature Counter Bar ONLY on 1-6 (Timing Counter) and 2-4 (Specific Counter)', () => {
      // 1-6 shows Rainbow brief + Timing Counter debut card with mini Counter Bar
      const onShow16 = jest.fn();
      const view16 = render(
        wrap(
          <LevelPreview
            level={getLevel('1-6')}
            save={createSaveBefore('1-6')}
            onClose={noop}
            onPlay={noop}
            onSelectFighter={noop}
            onSelectCharm={noop}
            onShowMechanic={onShow16}
          />
        )
      );
      expect(view16.getByTestId('preview-counter-intro')).toBeTruthy();
      expect(view16.getByTestId('brief-visual-counter')).toBeTruthy();
      expect(view16.getByTestId('brief-counter-bar-preview')).toBeTruthy();
      expect(collectText(view16.getByTestId('preview-counter-intro')).join(' ')).toContain('ANY MATCH');
      fireEvent.press(view16.getByTestId('preview-counter-more'));
      expect(onShow16).toHaveBeenCalledWith('set_parry');
      view16.unmount();

      // 2-4 shows Hints brief (Hint bulb + glowing card) + Specific Counter debut card (ALL ORANGE)
      const onShow24 = jest.fn();
      const view24 = render(
        wrap(
          <LevelPreview
            level={getLevel('2-4')}
            save={createSaveBefore('2-4')}
            onClose={noop}
            onPlay={noop}
            onSelectFighter={noop}
            onSelectCharm={noop}
            onShowMechanic={onShow24}
          />
        )
      );
      expect(view24.getByTestId('brief-visual-hints')).toBeTruthy();
      expect(view24.getByTestId('brief-hint-btn-preview')).toBeTruthy();
      expect(view24.getByTestId('preview-counter-intro')).toBeTruthy();
      expect(view24.getByTestId('brief-visual-counter')).toBeTruthy();
      expect(collectText(view24.getByTestId('preview-counter-intro')).join(' ')).toContain('ALL ORANGE');
      fireEvent.press(view24.getByTestId('preview-counter-more'));
      expect(onShow24).toHaveBeenCalledWith('counter_parry');
      view24.unmount();

      // Non-debut levels (e.g. 2-6, 4-6, 5-1) must NOT spam the Counter debut card!
      for (const nonDebutId of ['1-7', '2-6', '4-6', '5-1']) {
        const viewOther = render(
          wrap(
            <LevelPreview
              level={getLevel(nonDebutId)}
              save={createMaxedSave()}
              onClose={noop}
              onPlay={noop}
              onSelectFighter={noop}
              onSelectCharm={noop}
              onShowMechanic={noop}
            />
          )
        );
        expect(viewOther.queryByTestId('preview-counter-intro')).toBeNull();
        expect(viewOther.queryByTestId('brief-visual-counter')).toBeNull();
        viewOther.unmount();
      }
    });

    it('reuses the matching authentic visual inside MechanicIntro ("See details") for Counter, Hints, and Snares', () => {
      const counterModal = render(wrap(<MechanicIntro mechanic={MECHANICS.set_parry} quiz={false} onClose={noop} />));
      expect(counterModal.getByTestId('brief-visual-counter')).toBeTruthy();
      expect(counterModal.getByTestId('brief-counter-bar-preview')).toBeTruthy();
      counterModal.unmount();

      const specificCounterModal = render(
        wrap(<MechanicIntro mechanic={MECHANICS.counter_parry} quiz={false} onClose={noop} />)
      );
      expect(specificCounterModal.getByTestId('brief-visual-counter')).toBeTruthy();
      specificCounterModal.unmount();

      const hintsModal = render(wrap(<MechanicIntro mechanic={MECHANICS.hints} quiz={false} onClose={noop} />));
      expect(hintsModal.getByTestId('brief-visual-hints')).toBeTruthy();
      expect(hintsModal.getByTestId('brief-hint-btn-preview')).toBeTruthy();
      hintsModal.unmount();

      const snareModal = render(wrap(<MechanicIntro mechanic={MECHANICS.snares} quiz={false} onClose={noop} />));
      expect(snareModal.getByTestId('brief-visual-snare')).toBeTruthy();
      snareModal.unmount();
    });

    it('interpolates 1-2 Hearts headline and sentence when displayHearts differs from 3 (e.g. Friendly Tailwind)', () => {
      const level12 = getLevel('1-2');
      const tailwindView = render(
        wrap(
          <BriefVisualCard
            level={level12}
            mech={MECHANICS[level12.introduces]}
            foeName="Poko-Spike"
            isNew={false}
            displayHearts={5}
            onMore={noop}
          />
        )
      );
      expect(tailwindView.getByText('5 Hearts')).toBeTruthy();
      expect(tailwindView.getByText('You have 5 hearts — wrong matches cost 1!')).toBeTruthy();
      tailwindView.unmount();
    });
  });
});
