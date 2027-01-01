import fs from 'node:fs';
import path from 'node:path';
import {
  LAB_CRIMSON_DARES,
  LAB_RELICS,
  LAB_SHOP_CRAFTS,
  LAB_WEAPONS,
  LAB_WEAPON_UNIONS,
} from '@/lab/catalog';
import { resolveLabItemArt } from '@/lab/itemArt';

const ROOT = path.resolve(__dirname, '..');

function parseRequireMap(src: string, constName: string): Map<string, string> {
  const m = src.match(new RegExp(`export\\s+const\\s+${constName}[^=]*=\\s*\\{([\\s\\S]*?)\\};`));
  if (!m) throw new Error(`Could not parse ${constName}`);
  const out = new Map<string, string>();
  for (const [, key, relPath] of m[1].matchAll(/['"]?([a-z0-9_-]+)['"]?\s*:\s*require\(['"]([^'"]+)['"]\)/g)) {
    out.set(key, relPath.replace(/^(\.\.\/)+/, ''));
  }
  return out;
}

function parseIconRegistry(): Map<string, string> {
  const src = fs.readFileSync(path.join(ROOT, 'src/components/Icon.tsx'), 'utf8');
  const bindings = new Map<string, string>();
  for (const [, sym, relPath] of src.matchAll(/const\s+(\w+)\s*=\s*require\(['"]([^'"]+)['"]\)/g)) {
    bindings.set(sym, relPath.replace(/^(\.\.\/)+/, ''));
  }
  const body = src.match(/const ICON_REGISTRY\s*=\s*\{([\s\S]*?)\}\s*as\s*const/)?.[1] ?? '';
  const out = new Map<string, string>();
  for (const [, key, sym] of body.matchAll(/'([a-z0-9-]+\/[a-z0-9-]+)'\s*:\s*(\w+)/g)) {
    const file = bindings.get(sym);
    if (file) out.set(key, file);
  }
  return out;
}

describe('Summit Peak 100% Unique Item Art', () => {
  const nb3Src = fs.readFileSync(path.join(ROOT, 'src/components/papercraft/nb3IconAssets.ts'), 'utf8');
  const weaponSm = parseRequireMap(nb3Src, 'NB3_WEAPON_ICONS');
  const weaponHd = parseRequireMap(nb3Src, 'NB3_WEAPON_ICONS_HD');
  const itemFiles = parseRequireMap(nb3Src, 'NB3_ITEM_ICONS');
  const passiveFiles = parseRequireMap(nb3Src, 'NB3_PASSIVE_ICONS');
  const iconFiles = parseIconRegistry();

  it('gives every weapon, relic, craft, crimson dare, and iconic cross-union its own unique on-disk WebP', () => {
    const ownersByFile = new Map<string, string[]>();
    const check = (
      label: string,
      kind: 'weapon' | 'relic' | 'craft' | 'dare' | 'union',
      id: string,
      icon: Parameters<typeof resolveLabItemArt>[2],
      artId?: string
    ) => {
      const ref = resolveLabItemArt(kind, id, icon, artId);
      const file =
        ref.kind === 'weapon'
          ? weaponSm.get(ref.id)
          : ref.kind === 'item'
            ? itemFiles.get(ref.id)
            : ref.kind === 'passive'
              ? passiveFiles.get(ref.id)
              : iconFiles.get(ref.name);

      expect(file).toBeDefined();
      expect(fs.existsSync(path.join(ROOT, file!))).toBe(true);
      const list = ownersByFile.get(file!) ?? [];
      list.push(label);
      ownersByFile.set(file!, list);
    };

    for (const w of LAB_WEAPONS) check(`weapon:${w.id}`, 'weapon', w.id, w.icon);
    for (const r of LAB_RELICS) check(`relic:${r.id}`, 'relic', r.id, r.icon, r.artId);
    for (const c of LAB_SHOP_CRAFTS) check(`craft:${c.id}`, 'craft', c.id, c.icon);
    for (const d of LAB_CRIMSON_DARES) check(`dare:${d.id}`, 'dare', d.id, d.icon);
    for (const u of LAB_WEAPON_UNIONS) check(`union:${u.id}`, 'union', u.id, u.icon);

    const duplicates = [...ownersByFile.entries()].filter(([, owners]) => owners.length > 1);
    expect(duplicates).toEqual([]);
    const totalItems =
      LAB_WEAPONS.length +
      LAB_RELICS.length +
      LAB_SHOP_CRAFTS.length +
      LAB_CRIMSON_DARES.length +
      LAB_WEAPON_UNIONS.length;
    expect(ownersByFile.size).toBe(totalItems);
  });

  it('backs all 36 weapons with dual-tier sm + hd WebP assets', () => {
    for (const w of LAB_WEAPONS) {
      const ref = resolveLabItemArt('weapon', w.id, w.icon);
      expect(ref.kind).toBe('weapon');
      if (ref.kind === 'weapon') {
        expect(weaponSm.get(ref.id)).toBeDefined();
        expect(weaponHd.get(ref.id)).toBeDefined();
        expect(fs.existsSync(path.join(ROOT, weaponSm.get(ref.id)!))).toBe(true);
        expect(fs.existsSync(path.join(ROOT, weaponHd.get(ref.id)!))).toBe(true);
      }
    }
  });
});
