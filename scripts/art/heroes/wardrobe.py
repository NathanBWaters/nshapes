"""Repaint the wardrobe: the old flat drawing of an item is the design, the heroes' paint is the style.

usage: wardrobe.py <drawings dir> <out dir> [item ...]
Then cut, dye and place them with wardrobe.mjs.
"""
import json, sys, tempfile
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from PIL import Image
from items import STYLE
from nb import generate

HERE = Path(__file__).parent
ITEMS = json.loads((HERE / 'wardrobe.json').read_text())
MANY = """Paint its loose paper-puppet pieces: exactly {n} separate pieces in one row from left to right, in this order, with a wide empty gap between them so that they never touch or overlap:
{listed}
Paint every piece large enough to show its details."""


def design(drawings: Path, item: str, tmp: str) -> Path:
    """The old drawing's parts side by side on paper."""
    parts = [Image.open(p).convert('RGBA') for p in sorted(drawings.glob(f'{item}-*-0.png'), key=lambda p: '-main-' not in p.name)]
    k = min(1000 / (sum(p.width for p in parts) + 60 * len(parts)), 560 / max(p.height for p in parts))
    parts = [p.resize((max(1, int(p.width * k)), max(1, int(p.height * k))), Image.LANCZOS) for p in parts]
    sheet = Image.new('RGB', (1120, 640), 'white')
    x = (1120 - sum(p.width for p in parts) - 60 * (len(parts) - 1)) // 2
    for p in parts:
        sheet.paste(p, (x, (640 - p.height) // 2), p)
        x += p.width + 60
    out = Path(tmp) / f'{item}.png'
    sheet.save(out)
    return out


def paint(drawings: Path, out: Path, item: str) -> str:
    pieces = list(ITEMS[item].values())
    what = f'Paint this one object: {pieces[0]}.' if len(pieces) == 1 else MANY.format(n=len(pieces), listed='\n'.join(f'{i + 1}. {p}' for i, p in enumerate(pieces)))
    with tempfile.TemporaryDirectory() as tmp:
        ref = design(drawings, item, tmp)
        w, h = Image.open(sorted(drawings.glob(f'{item}-*-0.png'))[0]).size
        aspect = '16:9' if len(pieces) > 1 else '3:2' if w > h * 1.3 else '2:3' if h > w * 1.3 else '1:1'
        generate(f"""Images 1-3 are characters from our game: match their art style EXACTLY - hand-painted storybook watercolour and gouache shading, warm dark-brown ink outline of slightly varying weight, soft highlights, matte paper grain, charming and funny.
Image 4 is a flat, rough design drawing of a costume item for them. Repaint that item in the style of images 1-3: the same object with the SAME colours, the same pose, tilt and overall proportions, but beautifully painted, with real material texture, richer details and much more charm. Do not copy its flat vector look.
{what}
Each piece is complete, with a closed ink outline all the way round, and fills most of the picture without touching its edges. Nothing else in the picture: no character wearing it, no head, no body, no text, no labels, no ground, no shadow, no white sticker border, no paper sheet. Transparent background.""",
                 STYLE + [ref], out / f'{item}.png', aspect=aspect, size='1K')
    return item


if __name__ == '__main__':
    drawings, out = Path(sys.argv[1]), Path(sys.argv[2])
    def safe(i):
        try: return paint(drawings, out, i)
        except Exception as e: return f'{i} FAILED {e}'
    with ThreadPoolExecutor(14) as ex:
        for r in ex.map(safe, sys.argv[3:] or list(ITEMS)): print(r, flush=True)
