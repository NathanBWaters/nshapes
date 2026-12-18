/**
 * Guardrails for Workstream A1:
 *  1. Global Pink -> Purple card-color rename (Orange (O) / Blue (B) / Purple (P))
 *  2. Internal synergy ID `color_pink` -> `color_purple` with backwards-compatible normalization
 *  3. Strict 1-sentence Armory weapon summaries (<= 125 chars, zero digits/math-soup,
 *     zero "stays on your belt forever / never used up" trailer, zero 2-paragraph descriptions)
 */
import { ALL_ARMORY_WEAPON_IDS, armoryBaseWeapon } from '@/adventure/data/armory';
import { readFightMetric } from '@/adventure/data/bounties';
import { describeTraitLocks } from '@/adventure/data/dimensions';
import { EVOLUTION_TRIGGER_META } from '@/adventure/data/evolutionTriggers';
import {
  SYNERGY_ATTR_IDS,
  SYNERGY_ATTR_META,
  createInitialFightMetrics,
  expandFilterGroups,
  isLegacySynergyAttrId,
  isSynergyAttrId,
  normalizeSynergyCounters,
  normalizeSynergyId,
} from '@/adventure/data/synergy';
import { WEAPON_EVOLUTIONS } from '@/adventure/data/weaponEvolutions';
import { WEAPON_GUIDE } from '@/adventure/data/weaponGuide';
import { BASE_BUILD, buildWeapon } from '@/adventure/data/weaponStats';
import { EVOLUTION_SUMMARIES, WEAPON_SUMMARIES } from '@/adventure/data/weaponSummaries';
import { describeChallengeDef } from '@/adventure/engine/challenges';
import { createNewSave, reconcileUnlocks } from '@/adventure/progress';
import { BASE_TRIGGER_SPECS, SWAP_DEFS, SWAP_LENSES } from '@/adventure/swaps/catalog';
import type { AdventureSave, SummitBlueprint } from '@/adventure/types';
import { normalizeSynergyTagIds } from '@/analytics/normalizers';
import { parseClientMessage } from '@/coop/protocol';
import {
  COLORBLIND_COLOR_CODES,
  COLORBLIND_COLOR_LABELS,
  cardColorLabel,
  formatChallengeText,
} from '@/utils/cardColors';
import { COLOR_DISPLAY_NAME, formatColorName } from '@/utils/cardVisuals';

describe('Pink -> Purple card-color rename & color_pink -> color_purple migration', () => {
  it('uses Orange (O), Blue (B), Purple (P) everywhere in card color helpers', () => {
    expect(COLORBLIND_COLOR_CODES).toEqual({ red: 'O', green: 'B', purple: 'P' });
    expect(COLORBLIND_COLOR_LABELS).toEqual({ red: 'orange', green: 'blue', purple: 'purple' });
    expect(COLOR_DISPLAY_NAME).toEqual({ red: 'Orange', green: 'Blue', purple: 'Purple' });
    expect(cardColorLabel('purple')).toBe('purple');
    expect(formatColorName('purple')).toBe('Purple');
    expect(formatChallengeText('Make 2 all-purple matches', true)).toBe('Make 2 all-purple (P) matches');
    expect(formatChallengeText('Make 2 all-pink matches', true)).toBe('Make 2 all-purple (P) matches');
    expect(describeTraitLocks({ color: 'purple', shape: 'oval' }, [])).toBe('All Purple Circles');
    expect(describeChallengeDef({ kind: 'colorSweep' })).toBe('Make an All-Orange, All-Blue, and All-Purple match');
  });

  it('renames synergy ID color_pink -> color_purple with backwards-compatible normalizers', () => {
    expect(SYNERGY_ATTR_IDS).toContain('color_purple');
    expect(SYNERGY_ATTR_IDS as readonly string[]).not.toContain('color_pink');
    expect(isSynergyAttrId('color_purple')).toBe(true);
    expect(isSynergyAttrId('color_pink')).toBe(false);
    expect(isLegacySynergyAttrId('color_pink')).toBe(true);

    expect(normalizeSynergyId('color_pink')).toBe('color_purple');
    expect(normalizeSynergyId('color_purple')).toBe('color_purple');
    expect(normalizeSynergyId('burn')).toBe('burn');
    expect(normalizeSynergyId('nonexistent_node')).toBeNull();
    expect(normalizeSynergyId(null)).toBeNull();

    const normalized = normalizeSynergyCounters({ color_pink: 3, color_purple: 2, burn: 5, invalid: 99 });
    expect(normalized.color_purple).toBe(5);
    expect(normalized.burn).toBe(5);
    expect('color_pink' in normalized).toBe(false);

    expect(expandFilterGroups(['color_pink'])).toEqual(['color_purple']);
    expect(normalizeSynergyTagIds(['color_pink', 'color_purple', 'burn', 'bad'])).toEqual(['color_purple', 'burn']);

    const metrics = createInitialFightMetrics(12);
    metrics.synergy.color_purple = 7;
    expect(readFightMetric(metrics, 'synergy_color_pink' as never)).toBe(7);
    expect(readFightMetric(metrics, 'synergy_color_purple')).toBe(7);
  });

  it('migrates legacy color_pink in saved Summit Blueprints and Co-Op SYNERGY_DELTA payloads', () => {
    const legacyBp: SummitBlueprint = {
      id: 'bp-legacy-pink',
      weaponId: 'blast-powder',
      name: 'Legacy Purple Bloom Blast',
      swaps: [
        {
          swapId: 'swap:trigger:all-pink',
          weaponId: 'blast-powder',
          slot: 'base_trigger',
          source: 'blueprint',
          label: 'Purple Bloom',
          payload: {
            slot: 'base_trigger',
            spec: {
              ...BASE_TRIGGER_SPECS['all-pink'],
              addsSynergy: ['color_pink' as never],
            },
          },
        },
      ],
      provenance: {
        fighter: 'Orange Tabby',
        ascension: 1,
        actCleared: 3,
        wonClimb: true,
        seed: 42,
        savedAt: 1_700_000_000_000,
      },
    };
    const save: AdventureSave = {
      ...createNewSave(),
      armory: ['blast-powder'],
      charms: ['blast-powder'],
      summitBlueprints: [legacyBp],
    };
    const reconciled = reconcileUnlocks(save);
    const firstPayload = reconciled.summitBlueprints?.[0]?.swaps[0]?.payload;
    expect(firstPayload?.slot).toBe('base_trigger');
    if (firstPayload?.slot === 'base_trigger') {
      expect(firstPayload.spec.addsSynergy).toEqual(['color_purple']);
    }

    const parsed = parseClientMessage({ type: 'SYNERGY_DELTA', deltas: { color_pink: 4, burn: 2 } });
    expect(parsed).toEqual({ type: 'SYNERGY_DELTA', deltas: { color_purple: 4, burn: 2 } });
  });

  it('has zero player-facing "Pink" in card-color copy across synergies, triggers, weapons, evolutions, and swaps', () => {
    const offenders: string[] = [];
    const check = (loc: string, text: string | undefined) => {
      if (text && /\bpink\b/i.test(text)) offenders.push(`${loc}: ${text}`);
    };

    for (const meta of Object.values(SYNERGY_ATTR_META)) {
      check(`synergy.${meta.id}.label`, meta.label);
      check(`synergy.${meta.id}.description`, meta.description);
      check(`synergy.${meta.id}.antiDescription`, meta.antiDescription);
    }
    for (const trig of Object.values(EVOLUTION_TRIGGER_META)) {
      check(`trigger.${trig.id}.label`, trig.label);
    }
    for (const id of ALL_ARMORY_WEAPON_IDS) {
      const w = buildWeapon(armoryBaseWeapon(id)!, BASE_BUILD);
      check(`weapon.${id}.summary`, WEAPON_SUMMARIES[id]);
      check(`weapon.${id}.description`, w.description);
      check(`weapon.${id}.shortDescription`, w.shortDescription);
      check(`weapon.${id}.flavorText`, w.flavorText);
      check(`weaponGuide.${id}.tip`, WEAPON_GUIDE[id]?.tip);
    }
    for (const evo of WEAPON_EVOLUTIONS) {
      check(`evo.${evo.id}.name`, evo.name);
      check(`evo.${evo.id}.tagline`, evo.tagline);
      check(`evo.${evo.id}.shortVerb`, evo.shortVerb);
      check(`evo.${evo.id}.summary`, EVOLUTION_SUMMARIES[evo.id]);
      check(`evo.${evo.id}.conditionText`, evo.conditionText);
      check(`evo.${evo.id}.conditionShort`, evo.conditionShort);
    }
    for (const lens of SWAP_LENSES) {
      check(`lens.${lens.id}.name`, lens.name);
      check(`lens.${lens.id}.summary`, lens.summary);
      check(`lens.${lens.id}.compatibleHint`, lens.compatibleHint);
    }
    for (const def of SWAP_DEFS) {
      check(`swap.${def.id}.name`, def.name);
      check(`swap.${def.id}.summary`, def.summary);
      check(`swap.${def.id}.hint`, def.hint);
    }

    expect(offenders).toEqual([]);
  });
});

describe('Show, Don’t Tell — Strict 1-Sentence Armory Weapon Copy Guardrails', () => {
  it('enforces 1 crisp sentence (<= 125 chars, zero digits/math-soup, zero belt-permanence trailer) on all 69 WEAPON_SUMMARIES', () => {
    expect(ALL_ARMORY_WEAPON_IDS).toHaveLength(69);
    for (const id of ALL_ARMORY_WEAPON_IDS) {
      const summary = WEAPON_SUMMARIES[id];
      expect({ id, defined: typeof summary === 'string' && summary.length >= 25 }).toEqual({ id, defined: true });
      const sentences = summary.match(/[.!?]/g) ?? [];
      expect({ id, summary, sentences: sentences.length }).toEqual({ id, summary, sentences: 1 });
      expect({ id, summary, lenOk: summary.length <= 125 }).toEqual({ id, summary, lenOk: true });
      expect({ id, summary, digits: /\d/.test(summary) }).toEqual({ id, summary, digits: false });
      expect({ id, summary, math: /[+×%<>=≤≥^]/.test(summary) }).toEqual({ id, summary, math: false });
      expect({ id, summary, trailer: /stays on your belt|never used up|\bpink\b/i.test(summary) }).toEqual({
        id,
        summary,
        trailer: false,
      });
    }
  });

  it('enforces concise single-paragraph weapon descriptions with zero belt-permanence trailers across all 69 Armory weapons', () => {
    for (const id of ALL_ARMORY_WEAPON_IDS) {
      const w = buildWeapon(armoryBaseWeapon(id)!, BASE_BUILD);
      expect({ id, hasParagraphBreak: w.description.includes('\n') }).toEqual({ id, hasParagraphBreak: false });
      expect({ id, hasTrailer: /stays on your belt|never used up/i.test(w.description) }).toEqual({
        id,
        hasTrailer: false,
      });
      expect({ id, lenOk: w.description.length <= 235 }).toEqual({ id, lenOk: true });
    }
  });
});
