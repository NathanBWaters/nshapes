/**
 * Generates optimized static visual assets for TrioEvo (NShapes):
 *   1. `assets/enemies/enemy-thumbs-pose0.webp` — 5×4 (`640×512`, `128×128` cells, WebP q92)
 *      combining `Pose0` (slot 0) of all 19 Wave 1 enemy sprite atlases plus `dozy-bunny`
 *      sleepy (slot 59) in slot 19 so MainMenu, AdventureMap, SpireMap, CritterGallery,
 *      and card/result thumbnails load 1 tiny sheet (~78 KB / 1.25 MB RGBA) instead of
 *      up to 19 full 64-frame atlases (4.43 MB / 96.25 MB RGBA).
 *   2. `assets/backdrops/*.webp` — crisp WebP q92 conversions of all 6 painted diorama
 *      stage backdrops & story ending plate (when source `.png` files are present).
 *
 * Usage:
 *   node scripts/generate-enemy-thumbs.mjs
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');

export const THUMB_COLS = 5;
export const THUMB_ROWS = 4;
export const THUMB_CELL_PX = 128;

/**
 * Locked 20-slot layout matching `ENEMY_THUMB_SLOTS` in `src/components/enemies/enemySpriteRegistry.ts`.
 * Slots 0..18 are canonical Pose0 (slot 0) of all 19 Wave 1 enemies; slot 19 is Dozy Bunny's
 * naturally-sleepy frame (slot 59) used on MainMenu & AdventureMap 1-1.
 */
export const ENEMY_THUMB_ENTRIES = [
  { slug: 'ancient-dragon', frame: 0 },
  { slug: 'the-hydra', frame: 0 },
  { slug: 'krakens-grasp', frame: 0 },
  { slug: 'the-reaper', frame: 0 },
  { slug: 'world-eater', frame: 0 },
  { slug: 'iron-shell', frame: 0 },
  { slug: 'hyena-boss', frame: 0 },
  { slug: 'dusty-mammoth', frame: 0 },
  { slug: 'stone-sentinel', frame: 0 },
  { slug: 'dozy-bunny', frame: 0 },
  { slug: 'prickle', frame: 0 },
  { slug: 'clover-frog', frame: 0 },
  { slug: 'sunny-gecko', frame: 0 },
  { slug: 'nutkin', frame: 0 },
  { slug: 'prism-moth', frame: 0 },
  { slug: 'old-quillback', frame: 0 },
  { slug: 'golden-mole', frame: 0 },
  { slug: 'bumble-bomber', frame: 0 },
  { slug: 'stalking-wolf', frame: 0 },
  { slug: 'dozy-bunny', frame: 59 },
];

const BACKDROP_SLUGS = [
  'meadow',
  'woods',
  'canyon',
  'peaks',
  'summit',
  'story-ending-plate',
];

const PYTHON_SCRIPT = `
import json, os, sys
from PIL import Image

cfg = json.loads(sys.argv[1])
root = cfg["root"]
cols = cfg["cols"]
rows = cfg["rows"]
cell_px = cfg["cellPx"]
entries = cfg["entries"]
backdrops = cfg["backdrops"]
quality = cfg["quality"]

# 1. Build 5x4 Pose0 enemy thumbnail sheet (640x512 RGBA WebP q92)
sheet = Image.new("RGBA", (cols * cell_px, rows * cell_px), (0, 0, 0, 0))
atlas_cache = {}
for idx, entry in enumerate(entries):
    slug = entry["slug"]
    frame = entry["frame"]
    atlas_path = os.path.join(root, "assets", "enemies", f"{slug}.webp")
    if slug not in atlas_cache:
        atlas_cache[slug] = Image.open(atlas_path).convert("RGBA")
    atlas = atlas_cache[slug]
    src_cell = atlas.width // 8
    src_col = frame % 8
    src_row = frame // 8
    crop = atlas.crop((
        src_col * src_cell,
        src_row * src_cell,
        (src_col + 1) * src_cell,
        (src_row + 1) * src_cell,
    ))
    if src_cell != cell_px:
        crop = crop.resize((cell_px, cell_px), Image.LANCZOS)
    dst_col = idx % cols
    dst_row = idx // cols
    sheet.paste(crop, (dst_col * cell_px, dst_row * cell_px))

thumb_out = os.path.join(root, "assets", "enemies", "enemy-thumbs-pose0.webp")
sheet.save(thumb_out, format="WEBP", quality=quality, method=6)
print(f"Wrote {os.path.relpath(thumb_out, root)}: {sheet.width}x{sheet.height}, {os.path.getsize(thumb_out)/1024:.1f} KB")

# 2. Convert backdrops PNG -> WebP q90 if source PNGs exist (keeps every NB3 backdrop <= 120 KB)
total_png = 0
total_webp = 0
for slug in backdrops:
    png_path = os.path.join(root, "assets", "backdrops", f"{slug}.png")
    webp_path = os.path.join(root, "assets", "backdrops", f"{slug}.webp")
    if not os.path.exists(png_path):
        continue
    png_sz = os.path.getsize(png_path)
    im = Image.open(png_path).convert("RGB")
    im.save(webp_path, format="WEBP", quality=90, method=6)
    webp_sz = os.path.getsize(webp_path)
    total_png += png_sz
    total_webp += webp_sz
    print(f"Converted {slug}: {png_sz/1024:.1f} KB PNG -> {webp_sz/1024:.1f} KB WebP ({im.width}x{im.height})")

if total_png > 0:
    print(f"Backdrops total: {total_png/1024:.1f} KB PNG -> {total_webp/1024:.1f} KB WebP ({(1 - total_webp/total_png)*100:.1f}% smaller)")
`;

function main() {
  const payload = JSON.stringify({
    root: ROOT,
    cols: THUMB_COLS,
    rows: THUMB_ROWS,
    cellPx: THUMB_CELL_PX,
    entries: ENEMY_THUMB_ENTRIES,
    backdrops: BACKDROP_SLUGS,
    quality: 92,
  });

  const out = execFileSync('python3', ['-c', PYTHON_SCRIPT, payload], {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'inherit'],
  });
  if (out) {
    process.stdout.write(out);
  }

  const outPath = path.join(ROOT, 'assets', 'enemies', 'enemy-thumbs-pose0.webp');
  if (!fs.existsSync(outPath)) {
    throw new Error(`Expected output missing: ${outPath}`);
  }
}

if (process.argv[1] === __filename) {
  main();
}
