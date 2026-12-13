/** Verification for all 91 Alien Invasion Mashimaro cosmetics & 61 Adventure battle cosmetic drops vs docs/alien-roster-manifest.json. */
import fs from 'fs';
import path from 'path';
import React from 'react';
import { render } from '@testing-library/react-native';
import { LEVELS, getLevel, isFinaleLevel } from '@/adventure/data/levels';
import { starRewards } from '@/adventure/data/rewards';
import { applyLevelResult, createNewSave } from '@/adventure/progress';
import { CosmeticThumb } from '@/components/wardrobe/CosmeticThumb';
import {
  ALL_WARDROBE_ASSET_KEYS, CHARACTERS, CHARACTERS_BY_ID, COSMETICS, COSMETICS_BY_ID, COSMETICS_BY_SLOT,
  MOCHI_INK, STARTER_WARDROBE_ASSET_KEYS, SkeletalRigRenderer, WARDROBE_UNLOCK_RULES, cosmeticsForAdventureLevel,
  cosmeticsForAdventureStar, cosmeticsForFinaleBoss, getCosmeticSwatchOptions, parseWardrobeAssetKey,
  resolveCosmeticColors, validateCharacterSockets, type CosmeticItemDef, type CosmeticSlot, type RigShapeSpec,
} from '@/rig';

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
    expect(COSMETICS.length).toBe(149);
    expect(new Set(COSMETICS.map(c => c.id)).size).toBe(COSMETICS.length);

    const expectedCategory: Record<ManifestNewCosmetic['origin'], string> = {
      game: 'NShapes Game', alien: 'Alien Tech', human_salvage: 'Earth Salvage',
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

  it('produces valid zero-NaN Mashimaro vector geometry for every single one of the 91 new cosmetics across all 15 characters and valid sockets', () => {
    for (const char of CHARACTERS) expect(validateCharacterSockets(char)).toMatchObject({ valid: true, errors: [] });

    for (const spec of MANIFEST.newCosmetics) {
      const item: CosmeticItemDef = COSMETICS_BY_ID[spec.id];
      const variants = [
        { tag: 'default', colors: item.defaultColors },
        ...(item.swatches ?? []).map(sw => ({ tag: sw.id, colors: resolveCosmeticColors(item, sw.id) })),
      ];
      const renderers = [
        ['back', item.renderBack], ['front', item.renderFront], ['anim', item.renderAnimated],
        ['torso', item.outfitLayers?.torso], ['neck', item.outfitLayers?.neck],
        ['armBack', item.outfitLayers?.armBack], ['armFront', item.outfitLayers?.armFront],
      ] as const;
      for (const char of CHARACTERS) {
        for (const v of variants) {
          let shapeCount = 0;
          const ctx = `${item.slot}:${item.id}@${char.id}[${v.tag}]`;
          for (const [k, fn] of renderers) {
            if (fn) shapeCount += assertValidShapes(fn(char.sockets, v.colors, char.id), `${ctx}.${k}`);
          }
          expect(shapeCount).toBeGreaterThan(0);
        }
      }
    }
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

  it('maps 100% of all 61 campaign Adventure levels to matching manifest cosmetics (1–3 per battle, 1:1 across 5-5 / 5-5B / 5-5C)', () => {
    expect(LEVELS).toHaveLength(61);
    expect(Object.keys(MANIFEST.levelCosmeticMap)).toHaveLength(61);
    const seen = new Set<string>();

    for (const level of LEVELS) {
      const entry = MANIFEST.levelCosmeticMap[level.id];
      expect(entry?.levelName).toBe(level.name);
      const levelCosmetics = cosmeticsForAdventureLevel(level.id);
      expect(levelCosmetics).toEqual(entry.cosmetics.map(c => `cosmetic:${c.id}`));
      if (isFinaleLevel(level)) {
        expect(levelCosmetics).toHaveLength(3);
        expect(cosmeticsForFinaleBoss(level.finaleBossSlug!)).toEqual(levelCosmetics);
      } else {
        expect(levelCosmetics.length).toBeGreaterThanOrEqual(1);
        expect(levelCosmetics.length).toBeLessThanOrEqual(3);
      }
      const slots = levelCosmetics.map(k => COSMETICS_BY_ID[k.slice('cosmetic:'.length)].slot);
      expect(new Set(slots).size).toBe(slots.length);

      const rewards = starRewards(level);
      const clearBucket = rewards[0]?.cosmetics ?? [];
      const bonusBucket = rewards[1]?.cosmetics ?? [];
      for (const star of [1, 2, 3] as const) {
        const expected = entry.cosmetics.filter(c => c.star === star).map(c => `cosmetic:${c.id}`);
        expect(cosmeticsForAdventureStar(level.id, star).filter(k => k.startsWith('cosmetic:'))).toEqual(expected);
        const bucket = star <= 2 ? clearBucket : bonusBucket;
        for (const key of expected) {
          expect(bucket).toContain(key);
          expect(seen.has(key)).toBe(false);
          seen.add(key);
        }
      }
    }
    expect(seen.size).toBe(127);
  });

  it('accounts for 100% of all 167 wardrobe assets (149 cosmetics + 10 eyes + 8 emotes) with zero duplicates or orphans', () => {
    expect(ALL_WARDROBE_ASSET_KEYS).toHaveLength(167);
    const seen = new Set<string>();
    for (const k of [...STARTER_WARDROBE_ASSET_KEYS, ...WARDROBE_UNLOCK_RULES.map(r => r.key)]) {
      expect(seen.has(k)).toBe(false);
      expect(parseWardrobeAssetKey(k)).not.toBeNull();
      seen.add(k);
    }
    expect(seen.size).toBe(ALL_WARDROBE_ASSET_KEYS.length);
    for (const k of ALL_WARDROBE_ASSET_KEYS) expect(seen.has(k)).toBe(true);
  });

  it('grants Scout Bloop and Commander Clank-Dome alien cosmetics seamlessly via applyLevelResult', () => {
    const res11 = applyLevelResult(createNewSave(), getLevel('1-1'), 3, 20);
    expect(res11.unlocks.filter(u => u.kind === 'cosmetic').map(u => u.id)).toEqual([
      'cosmetic:antennae_bobble_band', 'cosmetic:wooden_spoon_scepter', 'cosmetic:pajama_cape_blanket',
    ]);
    const res110 = applyLevelResult(res11.save, getLevel('1-10'), 3, 40);
    expect(res110.unlocks.filter(u => u.kind === 'cosmetic').map(u => u.id)).toEqual(expect.arrayContaining([
      'cosmetic:colander_space_helm', 'cosmetic:knight_tunic', 'cosmetic:plasma_ray_wand', 'emote:hero_bow',
    ]));
  });
});
