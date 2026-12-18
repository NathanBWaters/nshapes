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
import { LEVEL_CHALLENGES } from '@/adventure/data/levelChallenges';
import { FIGHTERS } from '@/adventure/data/fighters';
import { STORY, STORY_BOSS_CALLBACKS, STORY_ENDING_BEATS } from '@/adventure/data/story';
import { STARTER_KITS } from '@/spire/data/encounters';
import { ALIEN_ROSTER } from '@/utils/alienRoster';
import { getEnemySpeciesClass, isBossEnemy, isNaturallySleepyEnemy } from '@/components/enemies/enemyRegistry';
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

    it('restricts Counter mentions exclusively to Counter debuts (1-8, 2-6) and Axolotl Tidal Counter (3-5P)', () => {
      expect(Object.keys(COUNTER_DEBUT_BRIEFS).sort()).toEqual(['1-8', '2-6']);
      expect(COUNTER_DEBUT_BRIEFS['1-8'].mechanicId).toBe('set_parry');
      expect(COUNTER_DEBUT_BRIEFS['2-6'].mechanicId).toBe('counter_parry');

      const counterAllowed = new Set(['1-8', '2-6', '3-5P']);
      for (const level of allLevels) {
        if (counterAllowed.has(level.id)) continue;
        const brief = LEVEL_BRIEFS[level.id];
        expect(brief.sentence).not.toMatch(/\bcounter(s|ing)?\b|\bparry\b/i);
        expect(brief.visual).not.toBe('counter');
      }
    });

    it('matches exact Track B stage numbers and zero Pink card-color strings', () => {
      expect(LEVEL_BRIEFS['1-6'].sentence).toMatch(/purple/i);
      expect(LEVEL_BRIEFS['1-9'].visual).toBe('evolution');
      expect(LEVEL_BRIEFS['2-1'].badgeText).toBe('105s');
      expect(LEVEL_BRIEFS['2-3'].visual).toBe('hints');
      expect(LEVEL_BRIEFS['2-3'].sentence).toContain('3');
      expect(LEVEL_BRIEFS['2-4'].visual).toBe('bomb');
      expect(LEVEL_BRIEFS['2-4'].sentence).toContain('20-second');
      expect(LEVEL_BRIEFS['2-5'].visual).toBe('snare');
      expect(LEVEL_BRIEFS['2-6'].visual).toBe('power_cards');
      expect(LEVEL_BRIEFS['2-7'].visual).toBe('dud');
      expect(LEVEL_BRIEFS['2-8'].visual).toBe('flip');
      expect(LEVEL_BRIEFS['2-10'].sentence).toContain('10-second');
      expect(LEVEL_BRIEFS['3-9'].sentence).toContain('5 seconds');
      expect(LEVEL_BRIEFS['4-6'].sentence).toContain('15-second');
      expect(LEVEL_BRIEFS['4-7'].badgeText).toBe('60s');
      expect(LEVEL_BRIEFS['5-1'].sentence).toContain('18 seconds');
      expect(LEVEL_BRIEFS['5-1'].sentence).toContain('12-second');

      for (const brief of Object.values(LEVEL_BRIEFS)) {
        expect(`${brief.headline} ${brief.sentence}`).not.toMatch(/\bpink\b/i);
      }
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
      ['1-9', 'brief-visual-evolution'],
      ['1-10', 'brief-visual-armor'],
      ['2-1', 'brief-visual-timer'],
      ['2-2', 'brief-visual-evolution'],
      ['2-3', 'brief-visual-hints'],
      ['2-4', 'brief-visual-bomb'],
      ['2-5', 'brief-visual-snare'],
      ['2-6', 'brief-visual-power'],
      ['2-7', 'brief-visual-dud'],
      ['2-8', 'brief-visual-flip'],
      ['2-9', 'brief-visual-purity'],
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

    it('renders authentic live 3×3 Counter Bar ONLY on 1-8 (Timing Counter) and 2-6 (Specific Counter)', () => {
      // 1-8 shows Gold Coin brief + Timing Counter debut card with live Counter Bar
      const onShow18 = jest.fn();
      const view18 = render(
        wrap(
          <LevelPreview
            level={getLevel('1-8')}
            save={createSaveBefore('1-8')}
            onClose={noop}
            onPlay={noop}
            onSelectFighter={noop}
            onSelectCharm={noop}
            onShowMechanic={onShow18}
          />
        )
      );
      expect(view18.getByTestId('preview-counter-intro')).toBeTruthy();
      expect(view18.getByTestId('brief-visual-counter')).toBeTruthy();
      expect(view18.getByTestId('brief-counter-bar-preview')).toBeTruthy();
      expect(collectText(view18.getByTestId('preview-counter-intro')).join(' ')).toContain('ANY MATCH');
      fireEvent.press(view18.getByTestId('preview-counter-more'));
      expect(onShow18).toHaveBeenCalledWith('set_parry');
      view18.unmount();

      // 2-6 shows Power & Holo brief + Specific Counter debut card (ALL CIRCLES)
      const onShow26 = jest.fn();
      const view26 = render(
        wrap(
          <LevelPreview
            level={getLevel('2-6')}
            save={createSaveBefore('2-6')}
            onClose={noop}
            onPlay={noop}
            onSelectFighter={noop}
            onSelectCharm={noop}
            onShowMechanic={onShow26}
          />
        )
      );
      expect(view26.getByTestId('brief-visual-power')).toBeTruthy();
      expect(view26.getByTestId('preview-counter-intro')).toBeTruthy();
      expect(view26.getByTestId('brief-visual-counter')).toBeTruthy();
      expect(collectText(view26.getByTestId('preview-counter-intro')).join(' ')).toContain('ALL CIRCLES');
      fireEvent.press(view26.getByTestId('preview-counter-more'));
      expect(onShow26).toHaveBeenCalledWith('counter_parry');
      view26.unmount();

      // Non-debut levels (e.g. 1-6, 1-7, 2-4, 4-6, 5-1) must NOT spam the Counter debut card!
      for (const nonDebutId of ['1-6', '1-7', '2-4', '4-6', '5-1']) {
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

  describe('3. Alien Invasion Cohesion & Zero Legacy/Stale-Math Leaks', () => {
    const LEGACY_BIOME_RE = /Whispering Woods|Ember Canyon|Frozen Peaks|Overlord['’]s Castle|canyon bazaar/i;
    const LEGACY_ENEMY_RE = /\bants?\b|\bhyenas?\b|\bthe (bear|boar|wolf|hawk|raven|saboteur)\b|Marching Ants|The Ant Hill|Viper Pit|Bear Country|Wild Goose|Mole Hole|Shell Shock|Red Clover/i;
    const STALE_FORMULA_RE = /\+12\s*[&·]\s*×1\.8|10s Storm|\+7\s*&\s*×1\.35|skill tree|\bCauldron\b/i;

    it('keeps all briefs, levels, challenges, mechanics, roster, fighters, story, and Summit kits free of legacy animal/biome/formula leaks', () => {
      const surfaces: [string, string][] = [];
      for (const [id, brief] of Object.entries(LEVEL_BRIEFS)) {
        surfaces.push([`LEVEL_BRIEFS[${id}]`, `${brief.headline} ${brief.sentence}`]);
      }
      for (const lvl of [...LEVELS, ...PRACTICE_LEVELS]) {
        surfaces.push([`LEVEL[${lvl.id}].name`, lvl.name]);
        for (const f of lvl.foes) {
          if (f.name) surfaces.push([`LEVEL[${lvl.id}].foe.name`, f.name]);
          if (f.taunt) surfaces.push([`LEVEL[${lvl.id}].foe.taunt`, f.taunt]);
        }
      }
      for (const [id, list] of Object.entries(LEVEL_CHALLENGES)) {
        for (const ch of list) surfaces.push([`LEVEL_CHALLENGES[${id}]:${ch.id}`, `${ch.title} ${ch.description}`]);
      }
      for (const [id, m] of Object.entries(MECHANICS)) {
        surfaces.push([
          `MECHANICS[${id}]`,
          [m.title, m.tagline, ...m.body, m.coach ?? '', m.coachMark?.text ?? '', ...(m.fightTips?.map(t => `${t.title} ${t.text}`) ?? [])].join(' '),
        ]);
      }
      for (const a of ALIEN_ROSTER) {
        surfaces.push([`ALIEN_ROSTER[${a.slug}]`, `${a.alienName} ${a.title} ${a.taunt}`]);
      }
      for (const f of FIGHTERS) {
        surfaces.push([`FIGHTERS[${f.name}]`, `${f.summary} ${f.blurb}`]);
      }
      for (const [name, kit] of Object.entries(STARTER_KITS)) {
        surfaces.push([`STARTER_KITS[${name}]`, kit.tagline]);
      }
      for (const b of STORY.welcome) surfaces.push([`STORY.welcome:${b.scene}`, `${b.title} ${b.body}`]);
      for (const [id, line] of Object.entries(STORY_BOSS_CALLBACKS)) surfaces.push([`STORY_BOSS_CALLBACKS[${id}]`, line]);
      for (const b of STORY_ENDING_BEATS) surfaces.push([`STORY_ENDING_BEATS:${b.scene}`, `${b.title} ${b.body}`]);

      for (const [label, text] of surfaces) {
        expect({ label, text }).not.toEqual(expect.objectContaining({ text: expect.stringMatching(LEGACY_BIOME_RE) }));
        expect({ label, text }).not.toEqual(expect.objectContaining({ text: expect.stringMatching(LEGACY_ENEMY_RE) }));
        expect({ label, text }).not.toEqual(expect.objectContaining({ text: expect.stringMatching(STALE_FORMULA_RE) }));
      }
    });

    it('resolves canonical Alien Invasion enemy names cleanly in enemyRegistry motion/boss traits', () => {
      expect(isBossEnemy('Commander Clank-Dome')).toBe(true);
      expect(isBossEnemy('All the Brains')).toBe(true);
      expect(isBossEnemy('Chrono-Architect Zero')).toBe(true);
      expect(isBossEnemy('Chrono-Reaper Nyx')).toBe(true);
      expect(isBossEnemy('Tycoon Giggle-Dome')).toBe(true);
      expect(isNaturallySleepyEnemy('Snooze-Jar')).toBe(true);
      expect(isNaturallySleepyEnemy('Scout Bloop')).toBe(true);
      expect(getEnemySpeciesClass('Nebula Tri-Hydra')).toBe('hydra');
      expect(getEnemySpeciesClass('Arch-Psychic Draconis')).toBe('winged');
    });
  });
});
