"""Paint the living items: every item is one picture with its loose pieces side by side.

usage: items.py <out dir> [item ...]
Then cut them up with items.mjs <out dir>.
"""
import json, sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from nb import ROOT, generate

HERE = Path(__file__).parent
ITEMS = json.loads((HERE / 'items.json').read_text())
STYLE = [ROOT / f'assets/enemies/aliens/{s}/idle.webp' for s in ('scout-bloop', 'vault-beav')] + [HERE / 'source/concepts/orange_tabby.webp']


def paint(out: Path, item: str) -> str:
    pieces = ITEMS[item]
    listed = '\n'.join(f'{i + 1}. {what}' for i, what in enumerate(pieces.values()))
    generate(f"""Images 1-3 are characters from our game: match their art style EXACTLY - hand-painted storybook watercolour and gouache shading, warm dark-brown ink outline of slightly varying weight, soft highlights, matte paper grain, charming and funny.
Paint the loose paper-puppet pieces of a silly costume item for these characters. Exactly {len(pieces)} separate piece{'s' if len(pieces) > 1 else ''}, in one row from left to right, in this order, with a wide empty gap between them so that they never touch or overlap:
{listed}
Each piece is complete, with a closed ink outline all the way round. Paint small pieces large enough to show their details. Nothing else in the picture: no characters wearing it, no text, no labels, no numbers, no ground, no shadow, no white sticker border. Transparent background.""",
             STYLE, out / f'{item}.png', aspect='16:9' if len(pieces) > 1 else '1:1', size='1K')
    return item


if __name__ == '__main__':
    out = Path(sys.argv[1])
    def safe(i):
        try: return paint(out, i)
        except Exception as e: return f'{i} FAILED {e}'
    with ThreadPoolExecutor(12) as ex:
        for r in ex.map(safe, sys.argv[2:] or list(ITEMS)): print(r, flush=True)
