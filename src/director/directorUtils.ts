/** Internal shared helpers for `src/director/*` (not re-exported by `index.ts`). */
export const clamp = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, v));
export const round1 = (n: number): number => Math.round(n * 10) / 10;
export const round2 = (n: number): number => Math.round(n * 100) / 100;
export const round3 = (n: number): number => Math.round(n * 1000) / 1000;

export function resolveGeminiApiKey(explicit?: string): string | undefined {
  const trimmed = (explicit ?? (typeof process !== 'undefined' ? process.env?.GEMINI_API_KEY : undefined))?.trim();
  return trimmed || undefined;
}

export class GeminiHttpError extends Error {
  constructor(message: string, readonly transient: boolean, readonly status?: number) {
    super(message);
    this.name = 'GeminiHttpError';
  }
}

export async function postGeminiJson(
  endpoint: string, apiKey: string, payload: unknown, fetchImpl: typeof fetch, timeoutMs: number, label: string,
): Promise<unknown> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetchImpl(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });
    if (!res.ok) {
      const snippet = (await res.text().catch(() => '')).slice(0, 260);
      throw new GeminiHttpError(`${label} HTTP ${res.status}: ${snippet}`, res.status === 429 || res.status >= 500, res.status);
    }
    return (await res.json()) as unknown;
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') throw new GeminiHttpError(`${label} timed out after ${timeoutMs}ms`, true);
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

function collectInteractionItems(json: unknown) {
  if (!json || typeof json !== 'object') return null;
  const root = json as Record<string, unknown>;
  const stepItems: Record<string, unknown>[] = [];
  const stepStrings: string[] = [];
  if (Array.isArray(root.steps)) {
    const modelSteps = root.steps.filter(
      (s): s is Record<string, unknown> => Boolean(s) && typeof s === 'object' && (s as Record<string, unknown>).type === 'model_output',
    );
    for (const step of modelSteps.length ? [modelSteps[modelSteps.length - 1]] : root.steps) {
      if (!step || typeof step !== 'object') continue;
      const content = (step as Record<string, unknown>).content;
      if (typeof content === 'string') stepStrings.push(content);
      else if (Array.isArray(content)) content.forEach((it) => { if (it && typeof it === 'object') stepItems.push(it as Record<string, unknown>); });
    }
  }
  const outputItems = Array.isArray(root.outputs) ? root.outputs.filter((o): o is Record<string, unknown> => Boolean(o) && typeof o === 'object') : [];
  return { root, stepItems, stepStrings, outputItems };
}

export function extractInteractionText(json: unknown): string {
  const p = collectInteractionItems(json);
  if (!p) return '';
  if (typeof p.root.output_text === 'string' && p.root.output_text.trim()) return p.root.output_text.trim();
  const pick = (items: Record<string, unknown>[]) =>
    items.filter((r) => typeof r.text === 'string' && (r.type === 'text' || r.type === undefined)).map((r) => r.text as string);
  return [...p.stepStrings, ...pick(p.stepItems)].join('').trim() || pick(p.outputItems).join('').trim();
}

export function extractInteractionAudio(json: unknown): { data: string; mimeType?: string } | null {
  const p = collectInteractionItems(json);
  if (!p) return null;
  const pick = (rec: Record<string, unknown>, reqType: boolean) =>
    (!reqType || rec.type === 'audio') && typeof rec.data === 'string' && rec.data.length > 0
      ? { data: rec.data, mimeType: typeof rec.mime_type === 'string' ? rec.mime_type : undefined }
      : null;
  if (p.root.output_audio && typeof p.root.output_audio === 'object') {
    const hit = pick(p.root.output_audio as Record<string, unknown>, false);
    if (hit) return hit;
  }
  for (const item of [...p.stepItems, ...p.outputItems]) {
    const hit = pick(item, true);
    if (hit) return hit;
  }
  return null;
}

export async function writeBinaryInDir(outDir: string, fileName: string, bytes: Uint8Array): Promise<string> {
  const fsMod = ['fs', 'promises'].join('/');
  const pathMod = ['pa', 'th'].join('');
  type FsMod = { mkdir: (d: string, o?: { recursive?: boolean }) => Promise<unknown>; writeFile: (f: string, b: Uint8Array) => Promise<void> };
  type PathMod = { resolve: (...s: string[]) => string };
  const [fs, path] = typeof require === 'function'
    ? [(require as (id: string) => FsMod)(fsMod), (require as (id: string) => PathMod)(pathMod)]
    : await Promise.all([import(/* webpackIgnore: true */ 'node:' + fsMod), import(/* webpackIgnore: true */ 'node:' + pathMod)]);
  await fs.mkdir(outDir, { recursive: true });
  const filePath = path.resolve(outDir, fileName);
  await fs.writeFile(filePath, bytes);
  return filePath;
}
