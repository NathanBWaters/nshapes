"""Step 1: paint a full-body concept of each hero in the enemies' style.

usage: concepts.py <guides dir> <out dir> [hero ...]
The guide for a hero is <guides dir>/<hero>.png, a picture of its rig at rest.
"""
import json, sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from nb import ROOT, generate

HERE = Path(__file__).parent
HEROES = json.loads((HERE / 'heroes.json').read_text())
ALIENS = ROOT / 'assets/enemies/aliens'
STYLE = [ALIENS / f'{s}/idle.webp' for s in ('scout-bloop', 'puff-burr', 'vault-beav')]


def paint(guides: Path, out: Path, hero: str) -> str:
    h = HEROES[hero]
    generate(f"""Images 1-3 are characters from our game: match their art style EXACTLY - hand-painted storybook watercolour and gouache shading, warm dark-brown ink outline of slightly varying weight, soft highlights, blushing hatched cheeks, big glossy deep-brown eyes with bright white catchlights, matte paper grain.
Image 4 is the flat vector placeholder of our playable hero: keep its species, markings, front-facing pose, body proportions, size in frame, and the positions of head, ears, arms, feet and tail.
Redraw the hero of Image 4 as if the artist of Images 1-3 had painted it: {h['look']}. Personality: {h['soul']}. Large expressive glossy eyes, irresistible, full of character. Arms hang slightly away from the body so each limb reads as its own shape. Full body, centred, facing the viewer. NO clothes, NO props, NO text, NO background, NO floating icons, NO shadow, NO white sticker border. Transparent background.""",
             STYLE + [guides / f'{hero}.png'], out / f'{hero}.png', size='1K')
    return hero


if __name__ == '__main__':
    guides, out = Path(sys.argv[1]), Path(sys.argv[2])
    todo = sys.argv[3:] or list(HEROES)
    def safe(h):
        try: return paint(guides, out, h)
        except Exception as e: return f'{h} FAILED {e}'
    with ThreadPoolExecutor(12) as ex:
        for r in ex.map(safe, todo): print(r, flush=True)
