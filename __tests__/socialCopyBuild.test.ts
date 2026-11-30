import type { CharacterName } from '@/types';
import { createNewSave } from '@/adventure/progress';
import { parseShareUrlParams } from '@/adventure/dailySeed';
import { SKILL_NODES } from '@/adventure/data/skillTrees';
import { applyCopiedBuild } from '@/social/copyBuild';
import {
  formatClearTime,
  formatFriendCodeDisplay,
  normalizeFriendCode,
  normalizeReplayId,
  samplePaceHpPct,
  sanitizePaceTrace,
} from '@/social/protocol';

describe('Social protocol & Copy Build engine', () => {
  it('normalizes friend codes, replay ids, clear times, and URL query params', () => {
    expect(normalizeFriendCode('fox-942')).toBe('FOX942');
    expect(normalizeFriendCode('bad')).toBeUndefined();
    expect(formatFriendCodeDisplay('FOX942')).toBe('FOX-942');
    expect(normalizeReplayId('k7m2p9x')).toBe('K7M2P9X');
    expect(formatClearTime(42300)).toBe('0:42.3');
    expect(formatClearTime(125840)).toBe('2:05.8');

    const parsed = parseShareUrlParams('?friend=fox-942&replay=K7M2P9X&mode=adventure&level=1-4');
    expect(parsed.friend).toBe('FOX942');
    expect(parsed.replay).toBe('K7M2P9X');
    expect(parsed.levelId).toBe('1-4');
  });

  it('samples pace traces smoothly at arbitrary fight timestamps', () => {
    const trace = sanitizePaceTrace([
      { tMs: 0, foeHpPct: 1, dmg: 0 },
      { tMs: 10000, foeHpPct: 0.5, dmg: 100 },
      { tMs: 20000, foeHpPct: 0, dmg: 200 },
    ]);
    expect(samplePaceHpPct(trace, 0)).toBeCloseTo(1);
    expect(samplePaceHpPct(trace, 5000)).toBeCloseTo(0.75);
    expect(samplePaceHpPct(trace, 15000)).toBeCloseTo(0.25);
    expect(samplePaceHpPct(trace, 25000)).toBeCloseTo(0);
  });

  it('equips owned fighter, weapons, evolutions, and skills while reporting missing items with unlock hints', () => {
    const tabbyRoot = SKILL_NODES.find(n => n.fighter === 'Orange Tabby' && n.roots.length > 0)!;
    const tabbySecond = SKILL_NODES.find(
      n => n.fighter === 'Orange Tabby' && n.id !== tabbyRoot.id && n.links.includes(tabbyRoot.id)
    )!;

    const save = {
      ...createNewSave(),
      stars: { '1-1': 3, '1-2': 3, '1-3': 3 },
      armory: ['blast-powder', 'rainbow-charm'],
      unlockedWeaponEvolutions: ['blast-powder:cluster-charge'],
      unlockedFighters: ['Orange Tabby'] as CharacterName[],
    };

    const result = applyCopiedBuild(save, {
      fighter: 'Orange Tabby',
      weapons: [
        { id: 'blast-powder', level: 2, evolutionId: 'blast-powder:cluster-charge' },
        { id: 'rainbow-charm', level: 1, evolutionId: 'rainbow-charm:prism-arc' },
        { id: 'chrono-shard', level: 3 },
      ],
      skillNodes: [tabbyRoot.id, tabbySecond.id],
    });

    expect(result.save.selectedFighter).toBe('Orange Tabby');
    expect(result.appliedWeapons).toEqual(['blast-powder', 'rainbow-charm']);
    expect(result.save.charms).toEqual(['blast-powder', 'rainbow-charm']);
    expect(result.appliedEvolutions).toEqual(['blast-powder:cluster-charge']);
    expect(result.save.equippedEvolutions['blast-powder']).toBe('blast-powder:cluster-charge');
    expect(result.appliedSkills).toContain(tabbyRoot.id);

    // Missing: chrono-shard weapon + unowned evolution (if valid id)
    expect(result.missing.some(m => m.kind === 'weapon' && m.id === 'chrono-shard')).toBe(true);
    const chronoMissing = result.missing.find(m => m.id === 'chrono-shard')!;
    expect(chronoMissing.reason.length).toBeGreaterThan(5);
    expect(result.summary).toContain('not available yet');
  });

  it('reports locked fighter and its skills cleanly without crashing', () => {
    const foxRoot = SKILL_NODES.find(n => n.fighter === 'Sly Fox' && n.roots.length > 0)!;
    const save = {
      ...createNewSave(),
      armory: ['blast-powder'],
      unlockedFighters: ['Orange Tabby'] as CharacterName[],
    };

    const result = applyCopiedBuild(save, {
      fighter: 'Sly Fox',
      weapons: [{ id: 'blast-powder', level: 1 }],
      skillNodes: [foxRoot.id],
    });

    // Keeps existing fighter since Sly Fox isn't unlocked, still equips owned weapons!
    expect(result.save.selectedFighter).toBe('Orange Tabby');
    expect(result.appliedWeapons).toEqual(['blast-powder']);
    expect(result.missing.some(m => m.kind === 'fighter' && m.id === 'Sly Fox')).toBe(true);
    expect(result.missing.some(m => m.kind === 'skill' && m.id === foxRoot.id)).toBe(true);
  });
});
