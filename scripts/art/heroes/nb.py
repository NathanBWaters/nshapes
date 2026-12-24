"""Small Nano Banana client for the paper hero pipeline.

Reads GEMINI_API_KEY from the environment or .env.local and never prints it.
"""
import base64, json, os, sys, time, urllib.error, urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[3]
ENDPOINT = 'https://generativelanguage.googleapis.com/v1beta/interactions'
MODEL = 'gemini-nano-banana-3'


def api_key() -> str:
    key = os.environ.get('GEMINI_API_KEY')
    env = ROOT / '.env.local'
    if not key and env.exists():
        for line in env.read_text().splitlines():
            if line.startswith('GEMINI_API_KEY='):
                key = line.split('=', 1)[1].strip().strip('"\'')
    if not key:
        sys.exit('GEMINI_API_KEY is not set (environment or .env.local)')
    return key


def image_block(path) -> dict:
    p = Path(path)
    mime = {'.png': 'image/png', '.webp': 'image/webp', '.jpg': 'image/jpeg'}[p.suffix]
    return {'type': 'image', 'mime_type': mime, 'data': base64.b64encode(p.read_bytes()).decode()}


def images_in(raw: dict) -> list:
    out = []
    for step in raw.get('steps') or []:
        if step.get('type') == 'model_output':
            out += [b for b in step.get('content') or [] if b.get('type') == 'image' and b.get('data')]
    if not out and isinstance(raw.get('output_image'), dict) and raw['output_image'].get('data'):
        out = [raw['output_image']]
    if not out:
        out = [b for b in raw.get('outputs') or [] if b.get('type') == 'image' and b.get('data')]
    return [base64.b64decode(b['data']) for b in out]


def generate(prompt, refs, out, aspect='1:1', size='2K', transparent=True, thinking='high', tries=3, count=1):
    fmt = {'type': 'image', 'aspect_ratio': aspect, 'mime_type': 'image/png', 'image_size': size}
    if transparent:
        fmt['background'] = 'transparent'
    body = json.dumps({
        'model': MODEL,
        'input': [image_block(r) for r in refs] + [{'type': 'text', 'text': prompt}],
        'generation_config': {'thinking_level': thinking},
        'response_format': fmt,
    }).encode()
    err = None
    for n in range(tries):
        req = urllib.request.Request(ENDPOINT, body, {
            'x-goog-api-key': api_key(), 'Content-Type': 'application/json', 'Api-Revision': '2026-05-20'})
        try:
            with urllib.request.urlopen(req, timeout=240) as res:
                raw = json.load(res)
            imgs = images_in(raw)
            if len(imgs) >= count:
                out = Path(out)
                out.parent.mkdir(parents=True, exist_ok=True)
                for i, img in enumerate(imgs):
                    (out if i == 0 else out.with_name(f'{out.stem}-{i}{out.suffix}')).write_bytes(img)
                return out
            err = f"{len(imgs)} images, wanted {count}, status={raw.get('status')}"
        except urllib.error.HTTPError as e:
            err = f'HTTP {e.code}: {e.read()[:400].decode(errors="replace")}'
            if e.code in (400, 401, 403, 404):
                break
        except Exception as e:
            err = repr(e)[:300]
        time.sleep(4 * (n + 1))
    raise RuntimeError(err)
