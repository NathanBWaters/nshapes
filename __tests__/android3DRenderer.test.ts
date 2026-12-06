import {
  assertValidGlbArrayBuffer,
  buildFallbackUvArray,
  buildSmoothNormalArrays,
  buildWebGL2ContextTiers,
  createResilientWebGLContext,
  drawRoundedRect,
  fetchGlbArrayBuffer,
  type NumericAttributeLike,
} from '@/three/webglResilience';
import { resolveAssetModuleUrl } from '@/three/character3DAssets';

describe('Android 3D WebGL2 resilience', () => {
  test('buildWebGL2ContextTiers defaults preserveDrawingBuffer=false and degrades antialias -> stencil -> alpha', () => {
    const tiers = buildWebGL2ContextTiers(false);
    expect(tiers.length).toBeGreaterThanOrEqual(4);
    expect(tiers[0]).toMatchObject({
      antialias: true,
      alpha: true,
      stencil: true,
      preserveDrawingBuffer: false,
      powerPreference: 'default',
    });
    expect(tiers[1]).toMatchObject({ antialias: false, alpha: true, stencil: true });
    expect(tiers[2]).toMatchObject({ antialias: false, alpha: true, stencil: false });
    expect(tiers[3]).toMatchObject({ antialias: false, alpha: false, stencil: false });
  });

  test('createResilientWebGLContext falls back cleanly when Android GPU rejects antialias+stencil', () => {
    const attempts: WebGLContextAttributes[] = [];
    const mockCtx = {
      isContextLost: () => false,
      getContextAttributes: () => ({
        antialias: false,
        alpha: true,
        stencil: false,
        depth: true,
        preserveDrawingBuffer: false,
      }),
    } as unknown as WebGL2RenderingContext;

    const fakeCanvas = {
      getContext: (type: string, attrs?: WebGLContextAttributes) => {
        expect(type).toBe('webgl2');
        if (attrs) attempts.push({ ...attrs });
        // Simulate Adreno/Mali rejecting antialias or stencil combinations
        if (attrs?.antialias || attrs?.stencil) return null;
        return mockCtx;
      },
    } as unknown as HTMLCanvasElement;

    const res = createResilientWebGLContext(fakeCanvas, { preserveDrawingBuffer: false });
    expect(res.context).toBe(mockCtx);
    expect(res.tierIndex).toBe(2);
    expect(res.hasStencil).toBe(false);
    expect(res.hasAlpha).toBe(true);
    expect(res.antialias).toBe(false);
    expect(attempts.length).toBe(3);
  });

  test('createResilientWebGLContext falls back to opaque tier when alpha is rejected', () => {
    const mockCtx = {
      isContextLost: () => false,
      getContextAttributes: () => ({
        antialias: false,
        alpha: false,
        stencil: false,
        depth: true,
        preserveDrawingBuffer: false,
      }),
    } as unknown as WebGL2RenderingContext;

    const fakeCanvas = {
      getContext: (_type: string, attrs?: WebGLContextAttributes) =>
        attrs?.alpha ? null : mockCtx,
    } as unknown as HTMLCanvasElement;

    const res = createResilientWebGLContext(fakeCanvas, { preserveDrawingBuffer: false });
    expect(res.hasAlpha).toBe(false);
    expect(res.hasStencil).toBe(false);
    expect(res.tierIndex).toBe(3);
  });

  test('createResilientWebGLContext throws an actionable error when WebGL2 is completely unavailable', () => {
    const fakeCanvas = {
      getContext: () => null,
    } as unknown as HTMLCanvasElement;

    expect(() => createResilientWebGLContext(fakeCanvas)).toThrow(/WebGL2 is unavailable/i);
  });

  test('buildFallbackUvArray synthesizes zeroed UV coordinates for untextured GLB meshes', () => {
    const uvs = buildFallbackUvArray(4);
    expect(uvs.length).toBe(8);
    expect(Array.from(uvs)).toEqual([0, 0, 0, 0, 0, 0, 0, 0]);
  });

  test('buildSmoothNormalArrays never emits zero-length normals when color/normal attributes are missing or zero', () => {
    const zeroNorms: NumericAttributeLike = {
      count: 3,
      itemSize: 3,
      getX: () => 0,
      getY: () => 0,
      getZ: () => 0,
    };

    const fromZero = buildSmoothNormalArrays(3, null, zeroNorms, true);
    for (let i = 0; i < 3; i++) {
      const len = Math.hypot(
        fromZero.smoothArr[i * 3],
        fromZero.smoothArr[i * 3 + 1],
        fromZero.smoothArr[i * 3 + 2]
      );
      expect(len).toBeCloseTo(1, 4);
    }

    const fromMissing = buildSmoothNormalArrays(2, null, null, true);
    for (let i = 0; i < 2; i++) {
      expect(fromMissing.smoothArr[i * 3 + 1]).toBe(1);
      expect(fromMissing.weightArr[i]).toBe(1);
    }
  });

  test('drawRoundedRect falls back cleanly when ctx.roundRect is absent on older Android WebViews', () => {
    const ops: string[] = [];
    const fakeCtx = {
      moveTo: () => ops.push('moveTo'),
      lineTo: () => ops.push('lineTo'),
      arcTo: () => ops.push('arcTo'),
      closePath: () => ops.push('closePath'),
    } as unknown as CanvasRenderingContext2D;

    drawRoundedRect(fakeCtx, 10, 20, 100, 60, [8, 8, 20, 20]);
    expect(ops.filter((o) => o === 'arcTo')).toHaveLength(4);
    expect(ops[0]).toBe('moveTo');
    expect(ops[ops.length - 1]).toBe('closePath');
  });

  test('resolveAssetModuleUrl unwraps ESM default exports and uri objects cleanly', async () => {
    expect(await resolveAssetModuleUrl({ default: 'https://cdn.example.com/a.glb' })).toBe(
      'https://cdn.example.com/a.glb'
    );
    expect(await resolveAssetModuleUrl({ default: { uri: 'https://cdn.example.com/b.glb' } })).toBe(
      'https://cdn.example.com/b.glb'
    );
  });

  test('fetchGlbArrayBuffer accepts valid glTF binary magic and rejects HTML 404 or non-OK HTTP responses', async () => {
    const origFetch = global.fetch;
    try {
      const validBuf = new ArrayBuffer(16);
      const dv = new DataView(validBuf);
      dv.setUint32(0, 0x46546c67, true);
      dv.setUint32(4, 2, true);
      dv.setUint32(8, 16, true);

      expect(assertValidGlbArrayBuffer(validBuf)).toBe(validBuf);

      global.fetch = jest.fn().mockResolvedValue({
        ok: true,
        status: 200,
        arrayBuffer: async () => validBuf,
      }) as unknown as typeof fetch;

      const got = await fetchGlbArrayBuffer('https://example.com/model.glb');
      expect(got.byteLength).toBe(16);

      const htmlBuf = new TextEncoder().encode('<!DOCTYPE html><html></html>').buffer;
      global.fetch = jest.fn().mockResolvedValue({
        ok: true,
        status: 200,
        arrayBuffer: async () => htmlBuf,
      }) as unknown as typeof fetch;
      await expect(fetchGlbArrayBuffer('https://example.com/missing.glb')).rejects.toThrow(
        /not valid glTF\/GLB/i
      );

      global.fetch = jest.fn().mockResolvedValue({
        ok: false,
        status: 404,
      }) as unknown as typeof fetch;
      await expect(fetchGlbArrayBuffer('https://example.com/missing.glb')).rejects.toThrow(
        /HTTP 404/i
      );
    } finally {
      global.fetch = origFetch;
    }
  });
});
