"""Step 2: take a concept apart into registered paper-puppet layers.

usage: layers.py <concepts dir> <out dir> [hero ...]
Writes <hero>-body.png, <hero>-head.png, <hero>-bits.png and <hero>-nose.png, all on the concept's canvas.
"""
import json, sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from nb import generate

HERE = Path(__file__).parent
HEROES = json.loads((HERE / 'heroes.json').read_text())
KEEP = ('Edit this exact painting. Keep everything that remains at its EXACT original pixel position, size, colours, brushwork and '
        'outline: do not move, re-centre, enlarge or redraw it. Everything removed becomes fully transparent. Transparent background, no shadow, no white border. ')
EARS = {'axolotl': 'the feathery gill fronds on both sides', 'emperor_penguin': None, 'cairn_turtle': None, 'crafty_platypus': None, 'sleepy_sloth': None}
TAILS = {'emperor_penguin': None, 'cairn_turtle': 'the big shell behind the body and the small tail', 'chill_capybara': None, 'sleepy_sloth': None}

NOSES = {'emperor_penguin': 'the closed orange beak', 'crafty_platypus': 'the wide flat bill, with its mouth closed', 'plump_pig': 'the round snout with its two nostrils',
         'chill_capybara': 'the blunt boxy muzzle with its nose, without any mouth line', 'axolotl': None, 'cairn_turtle': None}

BODIES = {'panda': ' The upper third of the torso, the shoulders and chest, stays a soft charcoal band exactly as in the picture; only the belly below it is cream.'}


def asks(hero: str) -> dict:
    ears = EARS.get(hero, 'both ears')
    tail = TAILS.get(hero, 'the tail')
    nose = NOSES.get(hero, 'the small nose')
    limbs = ', '.join(x for x in (ears, tail, 'both arms', 'both feet') if x)
    out = {
        'body': KEEP + f'We are making a paper puppet and need its TORSO piece only. Remove the entire head, {limbs}. Paint in the parts of the torso '
                'that were hidden behind them, so the torso is one complete, smooth, plump pear-shaped piece of fur with a closed dark outline all the way round, '
                'including a rounded closed top where the neck was (extend it up a little under where the head sat).' + BODIES.get(hero, '') + ' Nothing else in the picture.',
        'head': KEEP + f'We are making a paper puppet and need its blank HEAD piece only. Remove the whole body, {limbs}. Also remove the face: no eyes, no eyebrows, no '
                'nose, no snout, no beak, no mouth, no whiskers, no blush. Paint the fur markings smoothly across where the face was (keep masks, eye patches, blazes and stripes). '
                'The head is one complete piece with a closed dark outline all the way round, including where the ears and body touched it. Nothing else in the picture.',
        'bits': KEEP + f'We are making a paper puppet and need its loose pieces. Remove the head, face and the torso completely. Keep only {limbs}, each at its original '
                'position. Each piece must be complete, with its own closed dark outline all the way round, slightly extended and rounded off at the end that was joined to the body or head. '
                'The pieces must not touch each other. Nothing else in the picture.',
    }
    if nose:
        out['nose'] = KEEP + f'We are making a paper puppet and need one small piece only: {nose}. Keep only {nose}, at its original position and size, complete with a closed '                'dark outline. Remove absolutely everything else: head, fur, eyes, mouth, cheeks, whiskers, ears, body. Nothing else in the picture.'
    return out


def cut(concepts: Path, out: Path, job) -> str:
    hero, layer, ask = job
    try:
        generate(ask, [concepts / f'{hero}.png'], out / f'{hero}-{layer}.png', size='1K')
        return f'{hero} {layer}'
    except Exception as e:
        return f'{hero} {layer} FAILED {e}'


if __name__ == '__main__':
    concepts, out = Path(sys.argv[1]), Path(sys.argv[2])
    todo = [t.split(':') for t in sys.argv[3:]] or [[h] for h in HEROES]
    jobs = [(t[0], k, a) for t in todo for k, a in asks(t[0]).items() if len(t) == 1 or k == t[1]]
    with ThreadPoolExecutor(16) as ex:
        for r in ex.map(lambda j: cut(concepts, out, j), jobs): print(r, flush=True)
