/**
 * Exhaustive verification for all 91 brand-new Alien Invasion Mashimaro cosmetics
 * (NShapes Game, Alien Tech, and Earth Salvage) and 59/59 Adventure campaign
 * battle cosmetic unlock distribution synchronized 1:1 with
 * `docs/alien-roster-manifest.json`.
 */
import fs from 'fs';
import path from 'path';
import React from 'react';
import { render } from '@testing-library/react-native';
import { LEVELS, getLevel } from '@/adventure/data/levels';
import { starRewards } from '@/adventure/data/rewards';
import { applyLevelResult, createNewSave } from '@/adventure/progress';
import { CosmeticThumb } from '@/components/wardrobe/CosmeticThumb';
import {
  ALL_WARDROBE_ASSET_KEYS,
  CHARACTERS,
  CHARACTERS_BY_ID,
  COSMETICS,
  COSMETICS_BY_ID,
  COSMETICS_BY_SLOT,
  MOCHI_INK,
  STARTER_WARDROBE_ASSET_KEYS,
  SkeletalRigRenderer,
  WARDROBE_UNLOCK_RULES,
  cosmeticsForAdventureLevel,
  cosmeticsForAdventureStar,
  cosmeticsForFinaleBoss,
  getCosmeticSwatchOptions,
  parseWardrobeAssetKey,
  resolveCosmeticColors,
  validateCharacterSockets,
  type CosmeticItemDef,
  type CosmeticSlot,
  type FinaleBossSlug,
  type RigShapeSpec,
} from '@/rig';

interface ManifestNewCosmetic {
  id: string;
  name: string;
  slot: CosmeticSlot;
  origin: 'game' | 'alien' | 'human_salvage';
  tagline: string;
  sourceLevelId: string;
  sourceEnemySlug: string;
}

interface ManifestLevelDrop {
  id: string;
  name: string;
  slot: CosmeticSlot;
  isNew: boolean;
  origin: string;
  star: 1 | 2 | 3;
  enemySlug: string;
}

interface ManifestLevelEntry {
  levelName: string;
  biome: string;
  isBranch: boolean;
  isBoss: boolean;
  cosmetics: ManifestLevelDrop[];
}

interface AlienRosterManifest {
  newCosmetics: ManifestNewCosmetic[];
  levelCosmeticMap: Record<string, ManifestLevelEntry>;
}

const MANIFEST_PATH = path.resolve(__dirname, '../docs/alien-roster-manifest.json');
const MANIFEST: AlienRosterManifest = JSON.parse(fs.readFileSync(MANIFEST_PATH, 'utf8'));

const BAD_NUM_TOKEN_RE = /(NaN|Infinity|undefined)/;

function assertValidShapes(shapes: readonly RigShapeSpec[], label: string): number {
  let count = 0;
  for (let i = 0; i < shapes.length; i++) {
    const s = shapes[i];
    const tag = `${label}[${i}]`;
    if (s.kind === 'group') {
      if (s.transform !== undefined) {
        expect({ tag, transform: s.transform }).not.toEqual(
          expect.objectContaining({ transform: expect.stringMatching(BAD_NUM_TOKEN_RE) })
        );
      }
      count += assertValidShapes(s.children, tag);
      continue;
    }
    count += 1;
    if ('d' in s && typeof s.d === 'string') {
      expect(s.d).not.toMatch(BAD_NUM_TOKEN_RE);
      expect(s.d.trim().length).toBeGreaterThan(2);
    }
    if ('points' in s && typeof s.points === 'string') {
      expect(s.points).not.toMatch(BAD_NUM_TOKEN_RE);
    }
    if ('stroke' in s && typeof s.stroke === 'string') {
      expect(s.stroke.toLowerCase()).not.toBe('#000000');
    }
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
    expect(COSMETICS.length).toBe(58 + 91); // 149 total wearable cosmetics

    const seenIds = new Set<string>();
    for (const item of COSMETICS) {
      expect(seenIds.has(item.id)).toBe(false);
      seenIds.add(item.id);
    }

    const expectedCategory: Record<ManifestNewCosmetic['origin'], string> = {
      game: 'NShapes Game',
      alien: 'Alien Tech',
      human_salvage: 'Earth Salvage',
    };

    for (const spec of MANIFEST.newCosmetics) {
      const def = COSMETICS_BY_ID[spec.id];
      expect(def).toBeDefined();
      expect(def.name).toBe(spec.name);
      expect(def.slot).toBe(spec.slot);
      expect(def.tagline).toBe(spec.tagline);
      expect(def.category).toBe(expectedCategory[spec.origin]);
      expect(def.free).toBe(true);
      expect(def.defaultColors.stroke).toBe(MOCHI_INK);
      expect(COSMETICS_BY_SLOT[spec.slot]).toContain(def);

      // Every new cosmetic has 3 distinct, non-duplicate colorway options
      const swatchOpts = getCosmeticSwatchOptions(def);
      expect(swatchOpts.length).toBeGreaterThanOrEqual(3);
      const sigs = swatchOpts.map(
        (o) => `${o.colors.primary}|${o.colors.secondary}|${o.colors.accent}`.toLowerCase()
      );
      expect(new Set(sigs).size).toBe(swatchOpts.length);
    }
  });

  it('produces valid zero-NaN Mashimaro vector geometry for every single one of the 91 new cosmetics across all 15 characters and valid sockets', () => {
    for (const char of CHARACTERS) {
      const check = validateCharacterSockets(char);
      expect(check.valid).toBe(true);
      expect(check.errors).toEqual([]);
    }

    for (const spec of MANIFEST.newCosmetics) {
      const item: CosmeticItemDef = COSMETICS_BY_ID[spec.id];
      const variants = [
        { tag: 'default', colors: item.defaultColors },
        ...(item.swatches ?? []).map((sw) => ({
          tag: sw.id,
          colors: resolveCosmeticColors(item, sw.id),
        })),
      ];

      for (const char of CHARACTERS) {
        for (const v of variants) {
          let shapeCount = 0;
          const ctx = `${item.slot}:${item.id}@${char.id}[${v.tag}]`;
          if (item.renderBack) {
            shapeCount += assertValidShapes(item.renderBack(char.sockets, v.colors, char.id), `${ctx}.back`);
          }
          if (item.renderFront) {
            shapeCount += assertValidShapes(item.renderFront(char.sockets, v.colors, char.id), `${ctx}.front`);
          }
          if (item.renderAnimated) {
            shapeCount += assertValidShapes(item.renderAnimated(char.sockets, v.colors, char.id), `${ctx}.anim`);
          }
          if (item.outfitLayers?.torso) {
            shapeCount += assertValidShapes(item.outfitLayers.torso(char.sockets, v.colors, char.id), `${ctx}.torso`);
          }
          if (item.outfitLayers?.neck) {
            shapeCount += assertValidShapes(item.outfitLayers.neck(char.sockets, v.colors, char.id), `${ctx}.neck`);
          }
          if (item.outfitLayers?.armBack) {
            shapeCount += assertValidShapes(item.outfitLayers.armBack(char.sockets, v.colors, char.id), `${ctx}.armBack`);
          }
          if (item.outfitLayers?.armFront) {
            shapeCount += assertValidShapes(item.outfitLayers.armFront(char.sockets, v.colors, char.id), `${ctx}.armFront`);
          }
          expect(shapeCount).toBeGreaterThan(0);
        }
      }
    }
  });

  it('renders every single one of the 91 new cosmetics cleanly in SkeletalRigRenderer and CosmeticThumb', () => {
    const tabby = CHARACTERS_BY_ID.orange_tabby;
    const axolotl = CHARACTERS_BY_ID.axolotl;

    // Render every single one of the 91 new cosmetics in CosmeticThumb + SkeletalRigRenderer
    // Batching across characters verifies full mount/render without runtime errors
    for (let i = 0; i < MANIFEST.newCosmetics.length; i++) {
      const spec = MANIFEST.newCosmetics[i];
      const item = COSMETICS_BY_ID[spec.id];
      const thumb = render(<CosmeticThumb item={item} size={52} />);
      expect(thumb.toJSON()).not.toBeNull();
      thumb.unmount();

      const char = i % 2 === 0 ? tabby : axolotl;
      const rig = render(
        <SkeletalRigRenderer
          character={char}
          equipped={{ [item.slot]: item }}
          size={110}
          animate={false}
        />
      );
      expect(rig.toJSON()).not.toBeNull();
      rig.unmount();
    }
  });

  it('maps 100% of all 59 campaign Adventure levels to matching manifest cosmetics (1–3 per standard battle + 3 per Finale Overlord on 5-5)', () => {
    expect(LEVELS).toHaveLength(59);
    expect(Object.keys(MANIFEST.levelCosmeticMap)).toHaveLength(59);

    const seenAdventureCosmetics = new Set<string>();

    for (const level of LEVELS) {
      const manifestEntry = MANIFEST.levelCosmeticMap[level.id];
      expect(manifestEntry).toBeDefined();
      expect(manifestEntry.levelName).toBe(level.name);

      const levelCosmetics = cosmeticsForAdventureLevel(level.id);
      const manifestKeys = manifestEntry.cosmetics.map((c) => `cosmetic:${c.id}`);
      expect(levelCosmetics).toEqual(manifestKeys);

      if (level.id === '5-5') {
        expect(levelCosmetics).toHaveLength(9);
        const bosses: FinaleBossSlug[] = [
          'all-the-brains',
          'nebula-tri-hydra',
          'chrono-architect-zero',
        ];
        for (const slug of bosses) {
          const bossKeys = cosmeticsForFinaleBoss(slug);
          expect(bossKeys).toHaveLength(3);
          const slots = bossKeys.map((k) => COSMETICS_BY_ID[k.slice('cosmetic:'.length)].slot);
          expect(new Set(slots).size).toBe(3); // Zero slot collisions per Finale Boss
        }
      } else {
        expect(levelCosmetics.length).toBeGreaterThanOrEqual(1);
        expect(levelCosmetics.length).toBeLessThanOrEqual(3);
        // Zero slot collisions on any single battle's alien drops
        const slots = levelCosmetics.map((k) => COSMETICS_BY_ID[k.slice('cosmetic:'.length)].slot);
        expect(new Set(slots).size).toBe(slots.length);
      }

      // Check star-by-star distribution matches manifest AND flows through Adventure `starRewards(level)`
      const rewards = starRewards(level);
      for (const star of [1, 2, 3] as const) {
        const expectedStarCosmetics = manifestEntry.cosmetics
          .filter((c) => c.star === star)
          .map((c) => `cosmetic:${c.id}`);
        const actualStarAssets = cosmeticsForAdventureStar(level.id, star);
        const actualStarCosmetics = actualStarAssets.filter((k) => k.startsWith('cosmetic:'));
        expect(actualStarCosmetics).toEqual(expectedStarCosmetics);
        for (const key of expectedStarCosmetics) {
          expect(rewards[star - 1].cosmetics ?? []).toContain(key);
          expect(seenAdventureCosmetics.has(key)).toBe(false);
          seenAdventureCosmetics.add(key);
        }
      }
    }

    expect(seenAdventureCosmetics.size).toBe(127);
  });

  it('accounts for 100% of all 167 wardrobe assets (149 cosmetics + 10 eyes + 8 emotes) with zero duplicates or orphans', () => {
    expect(ALL_WARDROBE_ASSET_KEYS).toHaveLength(149 + 10 + 8);
    const seen = new Set<string>();

    for (const k of STARTER_WARDROBE_ASSET_KEYS) {
      expect(seen.has(k)).toBe(false);
      expect(parseWardrobeAssetKey(k)).not.toBeNull();
      seen.add(k);
    }
    for (const rule of WARDROBE_UNLOCK_RULES) {
      expect(seen.has(rule.key)).toBe(false);
      expect(parseWardrobeAssetKey(rule.key)).not.toBeNull();
      seen.add(rule.key);
    }
    expect(seen.size).toBe(ALL_WARDROBE_ASSET_KEYS.length);
    for (const k of ALL_WARDROBE_ASSET_KEYS) {
      expect(seen.has(k)).toBe(true);
    }
  });

  it('grants Scout Bloop and Commander Clank-Dome alien cosmetics seamlessly via applyLevelResult', () => {
    const fresh = createNewSave();
    const res11 = applyLevelResult(fresh, getLevel('1-1'), 3, 20);
    const cos11 = res11.unlocks.filter((u) => u.kind === 'cosmetic').map((u) => u.id);
    expect(cos11).toEqual([
      'cosmetic:antennae_bobble_band',
      'cosmetic:wooden_spoon_scepter',
      'cosmetic:pajama_cape_blanket',
    ]);

    const res110 = applyLevelResult(res11.save, getLevel('1-10'), 3, 40);
    const cos110 = res110.unlocks.filter((u) => u.kind === 'cosmetic').map((u) => u.id);
    expect(cos110).toEqual(
      expect.arrayContaining([
        'cosmetic:colander_space_helm',
        'cosmetic:knight_tunic',
        'cosmetic:plasma_ray_wand',
        'emote:hero_bow',
      ])
    );
  });
});
