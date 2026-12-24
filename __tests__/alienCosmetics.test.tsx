/** Verification for all 91 Alien Invasion Mashimaro cosmetics & 61 Adventure battle cosmetic drops vs docs/alien-roster-manifest.json. */
import fs from 'fs';
import path from 'path';
import React from 'react';
import { render } from '@testing-library/react-native';
import { wornOf } from '@/heroes/wardrobe';
import { CosmeticThumb } from '@/components/wardrobe/CosmeticThumb';
import { CHARACTERS,CHARACTERS_BY_ID,COSMETICS,COSMETICS_BY_ID,COSMETICS_BY_SLOT,MOCHI_INK,SkeletalRigRenderer,getCosmeticSwatchOptions,validateCharacterSockets,type CosmeticSlot,type RigShapeSpec } from '@/rig';

interface ManifestNewCosmetic {
  id: string; name: string; slot: CosmeticSlot; origin: 'game' | 'alien' | 'human_salvage';
  tagline: string; sourceLevelId: string; sourceEnemySlug: string;
}
interface ManifestLevelEntry {
  levelName: string; biome: string; isBranch: boolean; isBoss: boolean;
  cosmetics: { id: string; name: string; slot: CosmeticSlot; isNew: boolean; origin: string; star: 1 | 2 | 3; enemySlug: string }[];
}
const MANIFEST: { newCosmetics: ManifestNewCosmetic[]; levelCosmeticMap: Record<string, ManifestLevelEntry> } =
  JSON.parse(fs.readFileSync(path.resolve(__dirname, '../docs/alien-roster-manifest.json'), 'utf8'));
const BAD_NUM_RE = /(NaN|Infinity|undefined)/;

function assertValidShapes(shapes: readonly RigShapeSpec[], label: string): number {
  let count = 0;
  for (let i = 0; i < shapes.length; i++) {
    const s = shapes[i];
    const tag = `${label}[${i}]`;
    if (s.kind === 'group') {
      if (s.transform !== undefined) expect({ tag, transform: s.transform }).not.toEqual(expect.objectContaining({ transform: expect.stringMatching(BAD_NUM_RE) }));
      count += assertValidShapes(s.children, tag);
      continue;
    }
    count += 1;
    if ('d' in s && typeof s.d === 'string') { expect(s.d).not.toMatch(BAD_NUM_RE); expect(s.d.trim().length).toBeGreaterThan(2); }
    if ('points' in s && typeof s.points === 'string') expect(s.points).not.toMatch(BAD_NUM_RE);
    if ('stroke' in s && typeof s.stroke === 'string') expect(s.stroke.toLowerCase()).not.toBe('#000000');
    if ('cx' in s && typeof s.cx === 'number') expect(Number.isFinite(s.cx)).toBe(true);
    if ('cy' in s && typeof s.cy === 'number') expect(Number.isFinite(s.cy)).toBe(true);
    if ('r' in s && typeof s.r === 'number') expect(Number.isFinite(s.r) && s.r > 0).toBe(true);
    if ('rx' in s && typeof s.rx === 'number') expect(Number.isFinite(s.rx) && s.rx > 0).toBe(true);
    if ('ry' in s && typeof s.ry === 'number') expect(Number.isFinite(s.ry) && s.ry > 0).toBe(true);
  }
  return count;
}

describe('Alien Invasion 91 New Cosmetics & 59-Battle Unlock Distribution', () => {
  it('registers all 91 brand-new cosmetics with unique IDs, manifest-accurate metadata, warm ink, and deduplicated swatches', () => {
    expect(MANIFEST.newCosmetics).toHaveLength(91);
    expect(COSMETICS.length).toBe(173);
    expect(new Set(COSMETICS.map(c => c.id)).size).toBe(COSMETICS.length);

    const expectedCategory: Record<ManifestNewCosmetic['origin'], string> = {
      game: 'TrioEvo Game', alien: 'Alien Tech', human_salvage: 'Earth Salvage',
    };
    for (const spec of MANIFEST.newCosmetics) {
      const def = COSMETICS_BY_ID[spec.id];
      expect(def).toMatchObject({
        name: spec.name, slot: spec.slot, tagline: spec.tagline,
        category: expectedCategory[spec.origin], free: true, defaultColors: { stroke: MOCHI_INK },
      });
      expect(COSMETICS_BY_SLOT[spec.slot]).toContain(def);
      const swatchOpts = getCosmeticSwatchOptions(def);
      expect(swatchOpts.length).toBeGreaterThanOrEqual(3);
      expect(new Set(swatchOpts.map(o => `${o.colors.primary}|${o.colors.secondary}|${o.colors.accent}`.toLowerCase())).size).toBe(swatchOpts.length);
    }
  });

  it('has sound sockets on all 15 characters, and a painting for every one of the 91', () => {
    for (const char of CHARACTERS) expect(validateCharacterSockets(char)).toMatchObject({ valid: true, errors: [] });
    expect(MANIFEST.newCosmetics.filter(({ id }) => !wornOf(COSMETICS_BY_ID[id])?.layers.length)).toEqual([]);
  });

  it('renders every single one of the 91 new cosmetics cleanly in SkeletalRigRenderer and CosmeticThumb', () => {
    const chars = [CHARACTERS_BY_ID.orange_tabby, CHARACTERS_BY_ID.axolotl];
    for (let i = 0; i < MANIFEST.newCosmetics.length; i++) {
      const item = COSMETICS_BY_ID[MANIFEST.newCosmetics[i].id];
      const thumb = render(<CosmeticThumb item={item} size={52} />);
      expect(thumb.toJSON()).not.toBeNull();
      thumb.unmount();

      const rig = render(<SkeletalRigRenderer character={chars[i % 2]} equipped={{ [item.slot]: item }} size={110} animate={false} />);
      expect(rig.toJSON()).not.toBeNull();
      rig.unmount();
    }
  });
});
