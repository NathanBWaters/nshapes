/**
 * Pure WebGL2 / Canvas2D / GLB mobile resilience utilities (zero Three.js dependency).
 *
 * Shared across `axolotlToonRenderer.ts`, `axolotlFaceAtlas.ts`, `cosmetic3DManager.ts`,
 * and `character3DAssets.ts` so Android Chrome / Android WebView / Samsung Internet
 * tile-based GPUs (Adreno / Mali) degrade cleanly instead of failing or rendering blank.
 */

export interface ResilientWebGLOptions {
  preserveDrawingBuffer?: boolean;
}

export interface ResilientWebGLContextResult {
  context: WebGL2RenderingContext;
  tierIndex: number;
  hasStencil: boolean;
  hasAlpha: boolean;
  antialias: boolean;
  preserveDrawingBuffer: boolean;
}

/**
 * Progressive WebGL2 context acquisition ladder designed for Android Chrome / Adreno / Mali
 * tile-based GPUs as well as iOS Safari & Desktop.
 *
 * Android tile GPUs frequently reject or blank-render WebGL2 contexts when
 * `preserveDrawingBuffer: true` + `antialias: true` + `alpha: true` + `stencil: true`
 * are requested together. Stepping down gracefully preserves 3D rendering across devices.
 */
export function buildWebGL2ContextTiers(
  preferPreserveDrawingBuffer = false
): WebGLContextAttributes[] {
  const tiers: WebGLContextAttributes[] = [];
  if (preferPreserveDrawingBuffer) {
    tiers.push({
      antialias: true,
      alpha: true,
      stencil: true,
      depth: true,
      preserveDrawingBuffer: true,
      powerPreference: 'default',
    });
  }
  tiers.push(
    {
      antialias: true,
      alpha: true,
      stencil: true,
      depth: true,
      preserveDrawingBuffer: false,
      powerPreference: 'default',
    },
    {
      antialias: false,
      alpha: true,
      stencil: true,
      depth: true,
      preserveDrawingBuffer: false,
      powerPreference: 'default',
    },
    {
      antialias: false,
      alpha: true,
      stencil: false,
      depth: true,
      preserveDrawingBuffer: false,
    },
    {
      antialias: false,
      alpha: false,
      stencil: false,
      depth: true,
      preserveDrawingBuffer: false,
    }
  );
  return tiers;
}

export function createResilientWebGLContext(
  canvas: HTMLCanvasElement,
  options?: ResilientWebGLOptions
): ResilientWebGLContextResult {
  const tiers = buildWebGL2ContextTiers(Boolean(options?.preserveDrawingBuffer));
  let lastError: unknown = null;

  for (let i = 0; i < tiers.length; i++) {
    const attrs = tiers[i];
    try {
      const ctx = canvas.getContext('webgl2', attrs) as WebGL2RenderingContext | null;
      if (ctx && (typeof ctx.isContextLost !== 'function' || !ctx.isContextLost())) {
        const actual =
          typeof ctx.getContextAttributes === 'function' ? ctx.getContextAttributes() : null;
        return {
          context: ctx,
          tierIndex: i,
          hasStencil: actual ? Boolean(actual.stencil) : Boolean(attrs.stencil),
          hasAlpha: actual ? actual.alpha !== false : Boolean(attrs.alpha),
          antialias: actual ? Boolean(actual.antialias) : Boolean(attrs.antialias),
          preserveDrawingBuffer: actual
            ? Boolean(actual.preserveDrawingBuffer)
            : Boolean(attrs.preserveDrawingBuffer),
        };
      }
    } catch (err) {
      lastError = err;
    }
  }

  const detail = lastError instanceof Error ? ` (${lastError.message})` : '';
  throw new Error(`WebGL2 is unavailable on this browser${detail}`);
}

export interface NumericAttributeLike {
  count: number;
  itemSize: number;
  getX(index: number): number;
  getY(index: number): number;
  getZ(index: number): number;
  getW?(index: number): number;
}

/**
 * Pure smooth-normal + outline-weight buffer builder with guaranteed unit-length normals
 * (falling back to `(0, 1, 0)` when both vertex colors and mesh normals are missing/zero)
 * so Adreno/Mali GLSL `normalize(...)` never produces `NaN`.
 */
export function buildSmoothNormalArrays(
  count: number,
  colorAttr?: NumericAttributeLike | null,
  normAttr?: NumericAttributeLike | null,
  swizzleBlenderZUp = true
): { smoothArr: Float32Array; weightArr: Float32Array; maxWeight: number } {
  const smoothArr = new Float32Array(count * 3);
  const weightArr = new Float32Array(count);
  let maxWeight = 0;

  if (colorAttr) {
    const hasAlpha = colorAttr.itemSize >= 4 && typeof colorAttr.getW === 'function';
    for (let i = 0; i < count; i++) {
      const bx = colorAttr.getX(i) * 2.0 - 1.0;
      const by = colorAttr.getY(i) * 2.0 - 1.0;
      const bz = colorAttr.getZ(i) * 2.0 - 1.0;
      let nx = bx;
      let ny = swizzleBlenderZUp ? bz : by;
      let nz = swizzleBlenderZUp ? -by : bz;
      let len = Math.hypot(nx, ny, nz);
      if (!(len > 1e-4) && normAttr) {
        nx = normAttr.getX(i);
        ny = normAttr.getY(i);
        nz = normAttr.getZ(i);
        len = Math.hypot(nx, ny, nz);
      }
      if (!(len > 1e-4)) {
        smoothArr[i * 3] = 0;
        smoothArr[i * 3 + 1] = 1;
        smoothArr[i * 3 + 2] = 0;
      } else {
        smoothArr[i * 3] = nx / len;
        smoothArr[i * 3 + 1] = ny / len;
        smoothArr[i * 3 + 2] = nz / len;
      }
      const rawW = hasAlpha ? colorAttr.getW!(i) : 1.0;
      const w = Number.isFinite(rawW) ? rawW : 1.0;
      weightArr[i] = w;
      if (w > maxWeight) maxWeight = w;
    }
  } else if (normAttr) {
    for (let i = 0; i < count; i++) {
      const nx = normAttr.getX(i);
      const ny = normAttr.getY(i);
      const nz = normAttr.getZ(i);
      const len = Math.hypot(nx, ny, nz);
      smoothArr[i * 3] = len > 1e-4 ? nx / len : 0;
      smoothArr[i * 3 + 1] = len > 1e-4 ? ny / len : 1;
      smoothArr[i * 3 + 2] = len > 1e-4 ? nz / len : 0;
      weightArr[i] = 1.0;
    }
    maxWeight = count > 0 ? 1.0 : 0;
  } else {
    for (let i = 0; i < count; i++) {
      smoothArr[i * 3] = 0;
      smoothArr[i * 3 + 1] = 1;
      smoothArr[i * 3 + 2] = 0;
      weightArr[i] = 1.0;
    }
    maxWeight = count > 0 ? 1.0 : 0;
  }

  return { smoothArr, weightArr, maxWeight };
}

/** Synthesizes a zero-filled 2D UV array for untextured GLB meshes lacking `TEXCOORD_0`. */
export function buildFallbackUvArray(vertexCount: number): Float32Array {
  return new Float32Array(Math.max(0, vertexCount) * 2);
}

/**
 * Portable Canvas2D rounded-rect path helper that uses native `ctx.roundRect` when present
 * and falls back cleanly to standard `arcTo` on older Android WebView / Samsung Internet builds.
 */
export function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  radii: number | readonly [number, number, number, number]
): void {
  if (typeof ctx.roundRect === 'function') {
    ctx.roundRect(x, y, w, h, radii as number | DOMPointInit[]);
    return;
  }
  const [rawTL, rawTR, rawBR, rawBL] =
    typeof radii === 'number' ? [radii, radii, radii, radii] : radii;
  const maxR = Math.min(w, h) / 2;
  const tl = Math.max(0, Math.min(maxR, rawTL));
  const tr = Math.max(0, Math.min(maxR, rawTR));
  const br = Math.max(0, Math.min(maxR, rawBR));
  const bl = Math.max(0, Math.min(maxR, rawBL));

  ctx.moveTo(x + tl, y);
  ctx.lineTo(x + w - tr, y);
  ctx.arcTo(x + w, y, x + w, y + tr, tr);
  ctx.lineTo(x + w, y + h - br);
  ctx.arcTo(x + w, y + h, x + w - br, y + h, br);
  ctx.lineTo(x + bl, y + h);
  ctx.arcTo(x, y + h, x, y + h - bl, bl);
  ctx.lineTo(x, y + tl);
  ctx.arcTo(x, y, x + tl, y, tl);
  ctx.closePath();
}

export function resolveWebRelativeUrl(rawUrl: string): string {
  if (
    !rawUrl ||
    rawUrl.startsWith('http://') ||
    rawUrl.startsWith('https://') ||
    rawUrl.startsWith('data:') ||
    rawUrl.startsWith('blob:') ||
    rawUrl.startsWith('file://')
  ) {
    return rawUrl;
  }
  if (typeof window !== 'undefined' && window.location?.href) {
    try {
      return new URL(rawUrl, window.location.href).toString();
    } catch {
      return rawUrl;
    }
  }
  return rawUrl;
}

/**
 * Validates that a downloaded ArrayBuffer starts with either binary glTF magic (`glTF`)
 * or JSON `{` (for `.gltf`), rejecting HTML 404 fallback pages cleanly.
 */
export function assertValidGlbArrayBuffer(buf: ArrayBuffer): ArrayBuffer {
  if (buf.byteLength < 12) {
    throw new Error(`3D asset truncated (${buf.byteLength} bytes)`);
  }
  const view = new DataView(buf);
  const magic = view.getUint32(0, true);
  const firstByte = view.getUint8(0);
  if (magic !== 0x46546c67 && firstByte !== 0x7b /* '{' */) {
    throw new Error('3D asset is not valid glTF/GLB binary');
  }
  return buf;
}

export async function fetchGlbArrayBuffer(url: string): Promise<ArrayBuffer> {
  const resolved = resolveWebRelativeUrl(url);
  const res = await fetch(resolved, { credentials: 'same-origin' });
  if (!res.ok) {
    throw new Error(`3D asset HTTP ${res.status} (${resolved})`);
  }
  const buf = await res.arrayBuffer();
  return assertValidGlbArrayBuffer(buf);
}
