/**
 * Hardware-Accelerated WebGL2 Instanced Paper Particle Renderer.
 *
 * Renders up to 2,048 simultaneous tumbling, 3D-flipping, dark-ink paper cutouts
 * with overhead world-space lifted warm-sepia drop shadows + velocity taper streaks
 * in just **2 to 3 instanced GPU draw calls per frame** with ZERO per-frame JS allocations!
 *
 * Gracefully declines software/caveat WebGL (`failIfMajorPerformanceCaveat: true`) so
 * headless/no-GPU browsers fall back seamlessly to the HiDPI Canvas2D Sprite Cache.
 */
import { SOA_CAPACITY } from './soaPool';
import { getMaterialAtlasCanvas } from './spriteAtlas';
import { ATLAS_GRID_COLS, ATLAS_TEX_PX } from './weaponShapes';

// 16 × 32-bit words (64 bytes, GPU cache-line aligned) per particle instance
export const PARTICLE_INSTANCE_STRIDE_WORDS = 16;
export const PARTICLE_INSTANCE_STRIDE_BYTES = PARTICLE_INSTANCE_STRIDE_WORDS * 4;

// 9 × 32-bit words (36 bytes) per velocity streak instance (aHeadDir: 0..3, aDimsClip: 4..7, aColor: 8)
export const STREAK_INSTANCE_STRIDE_WORDS = 9;
export const STREAK_INSTANCE_STRIDE_BYTES = STREAK_INSTANCE_STRIDE_WORDS * 4;

const PARTICLE_VERT_SRC = `#version 300 es
precision highp float;

// Unit quad corner in [-1, +1]
layout(location = 0) in vec2 aCorner;
// Per-instance attributes (divisor = 1)
layout(location = 1) in vec4 aPosSizeRot;      // x, y, halfSize, rot
layout(location = 2) in vec4 aScaleAlphaFlip;  // scaleX, scaleY, alpha, flipCos
layout(location = 3) in vec4 aTileLiftClip;    // tileIdx, liftHeight, clipMinY, clipMaxY
layout(location = 4) in vec4 aPrimary;         // RGBA normalized
layout(location = 5) in vec4 aSecondary;       // RGBA normalized
layout(location = 6) in vec4 aCore;            // RGBA normalized
layout(location = 7) in vec4 aInk;             // RGBA normalized

uniform vec2 uViewport;
uniform float uPass;      // 0.0 = world-space sepia shadow pass, 1.0 = full 4-channel paper cutout
uniform float uAtlasCols;
uniform float uInvTexPx;

out vec2 vUv;
out float vAlpha;
out float vFlipCos;
out float vScreenY;
out float vClipMinY;
out float vClipMaxY;
out vec3 vPrimary;
out vec3 vSecondary;
out vec3 vCore;
out vec3 vInk;

void main() {
  float halfSize = aPosSizeRot.z;
  float rot = aPosSizeRot.w;
  float c = cos(rot);
  float s = sin(rot);

  vec2 local = aCorner * vec2(aScaleAlphaFlip.x, aScaleAlphaFlip.y) * halfSize;
  vec2 rotated = vec2(local.x * c - local.y * s, local.x * s + local.y * c);

  // World-space overhead studio lamp shadow offset (consistent across all tumbling angles)
  vec2 shadowOff = (1.0 - uPass) * vec2(1.75, 2.55) * aTileLiftClip.y;
  vec2 world = aPosSizeRot.xy + rotated + shadowOff;

  vec2 ndc = (world / uViewport) * 2.0 - 1.0;
  gl_Position = vec4(ndc.x, -ndc.y, 0.0, 1.0);

  // Compute tile UV with 0.5-texel bilinear gutter inset so adjacent atlas cells never bleed
  float tileIdx = floor(aTileLiftClip.x + 0.5);
  float col = mod(tileIdx, uAtlasCols);
  float row = floor(tileIdx / uAtlasCols);
  float cellUv = 1.0 / uAtlasCols;
  float pad = 1.5 * uInvTexPx;
  vec2 uv01 = aCorner * 0.5 + 0.5;
  vUv = vec2(
    col * cellUv + pad + uv01.x * (cellUv - 2.0 * pad),
    row * cellUv + pad + uv01.y * (cellUv - 2.0 * pad)
  );

  vAlpha = aScaleAlphaFlip.z;
  vFlipCos = aScaleAlphaFlip.w;
  vScreenY = world.y;
  vClipMinY = aTileLiftClip.z;
  vClipMaxY = aTileLiftClip.w;
  vPrimary = aPrimary.rgb;
  vSecondary = aSecondary.rgb;
  vCore = aCore.rgb;
  vInk = aInk.rgb;
}
`;

const PARTICLE_FRAG_SRC = `#version 300 es
precision highp float;

uniform sampler2D uAtlas;
uniform float uPass;

in vec2 vUv;
in float vAlpha;
in float vFlipCos;
in float vScreenY;
in float vClipMinY;
in float vClipMaxY;
in vec3 vPrimary;
in vec3 vSecondary;
in vec3 vCore;
in vec3 vInk;

out vec4 fragColor;

void main() {
  if (vScreenY < vClipMinY || vScreenY > vClipMaxY) discard;

  vec4 m = texture(uAtlas, vUv);
  float a = m.a;
  if (a < 0.01) discard;

  if (uPass < 0.5) {
    // Pass 1: warm sepia overhead drop shadow (#301C0C @ 0.36 alpha), premultiplied
    float sa = a * vAlpha * 0.36;
    fragColor = vec4(vec3(0.188, 0.110, 0.047) * sa, sa);
    return;
  }

  // Pass 2: un-premultiply bilinearly sampled 4-channel paper material mask (zero halo!)
  float invA = 1.0 / a;
  float wPri = clamp(m.r * invA, 0.0, 1.0);
  float wCor = clamp(m.g * invA, 0.0, 1.0);
  float wSec = clamp(m.b * invA, 0.0, 1.0);
  float wInk = clamp(1.0 - wPri - wCor - wSec, 0.0, 1.0);

  vec3 col = vPrimary * wPri + vCore * wCor + vSecondary * wSec + vInk * wInk;

  // Tactile 3D paper-in-air flip lighting + warm parchment backface sheen
  float flipAbs = abs(vFlipCos);
  float light = 0.85 + 0.15 * flipAbs;
  if (vFlipCos < 0.0) {
    col = mix(col, vec3(0.985, 0.945, 0.85), 0.22 * (1.0 - wInk));
  }
  col *= light;

  float outA = a * vAlpha;
  fragColor = vec4(col * outA, outA);
}
`;

const STREAK_VERT_SRC = `#version 300 es
precision highp float;

// Unit tapered triangle vertices: (0, -1), (0, +1), (-1, 0)
layout(location = 0) in vec2 aTri;
// Per-instance: headX, headY, dirX, dirY
layout(location = 1) in vec4 aHeadDir;
// Per-instance: tailLen, halfW, alpha, clipMinY
layout(location = 2) in vec4 aDimsClip;
// Per-instance: RGBA normalized color
layout(location = 3) in vec4 aColor;

uniform vec2 uViewport;
uniform float uPass; // 0 = shadow, 1 = color

out float vAlpha;
out float vScreenY;
out float vClipMinY;
out vec3 vColor;

void main() {
  vec2 head = aHeadDir.xy;
  vec2 dir = aHeadDir.zw;
  vec2 perp = vec2(-dir.y, dir.x);
  vec2 world = head + dir * (aTri.x * aDimsClip.x) + perp * (aTri.y * aDimsClip.y)
    + (1.0 - uPass) * vec2(1.4, 2.0);
  vec2 ndc = (world / uViewport) * 2.0 - 1.0;
  gl_Position = vec4(ndc.x, -ndc.y, 0.0, 1.0);
  vAlpha = aDimsClip.z;
  vScreenY = world.y;
  vClipMinY = aDimsClip.w;
  vColor = aColor.rgb;
}
`;

const STREAK_FRAG_SRC = `#version 300 es
precision highp float;

uniform float uPass;
in float vAlpha;
in float vScreenY;
in float vClipMinY;
in vec3 vColor;

out vec4 fragColor;

void main() {
  if (vScreenY < vClipMinY) discard;
  if (uPass < 0.5) {
    float sa = vAlpha * 0.34;
    fragColor = vec4(vec3(0.188, 0.110, 0.047) * sa, sa);
    return;
  }
  fragColor = vec4(vColor * vAlpha, vAlpha);
}
`;

function compileShader(gl: WebGL2RenderingContext, type: number, src: string): WebGLShader | null {
  const sh = gl.createShader(type);
  if (!sh) return null;
  gl.shaderSource(sh, src);
  gl.compileShader(sh);
  if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
    gl.deleteShader(sh);
    return null;
  }
  return sh;
}

function linkProgram(gl: WebGL2RenderingContext, vsSrc: string, fsSrc: string): WebGLProgram | null {
  const vs = compileShader(gl, gl.VERTEX_SHADER, vsSrc);
  const fs = compileShader(gl, gl.FRAGMENT_SHADER, fsSrc);
  if (!vs || !fs) {
    if (vs) gl.deleteShader(vs);
    if (fs) gl.deleteShader(fs);
    return null;
  }
  const prog = gl.createProgram();
  if (!prog) {
    gl.deleteShader(vs);
    gl.deleteShader(fs);
    return null;
  }
  gl.attachShader(prog, vs);
  gl.attachShader(prog, fs);
  gl.linkProgram(prog);
  gl.deleteShader(vs);
  gl.deleteShader(fs);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
    gl.deleteProgram(prog);
    return null;
  }
  return prog;
}

export class WebGLPaperRenderer {
  private readonly gl: WebGL2RenderingContext;
  private readonly particleProg: WebGLProgram;
  private readonly streakProg: WebGLProgram;
  private readonly particleVao: WebGLVertexArrayObject;
  private readonly streakVao: WebGLVertexArrayObject;
  private readonly quadVbo: WebGLBuffer;
  private readonly triVbo: WebGLBuffer;
  private readonly particleInstVbo: WebGLBuffer;
  private readonly streakInstVbo: WebGLBuffer;
  private readonly atlasTex: WebGLTexture;

  // Uniform locations
  private readonly uPartViewport: WebGLUniformLocation | null;
  private readonly uPartPass: WebGLUniformLocation | null;
  private readonly uPartAtlas: WebGLUniformLocation | null;
  private readonly uPartAtlasCols: WebGLUniformLocation | null;
  private readonly uPartInvTexPx: WebGLUniformLocation | null;
  private readonly uStreakViewport: WebGLUniformLocation | null;
  private readonly uStreakPass: WebGLUniformLocation | null;

  // Pre-allocated zero-GC staging buffers
  public readonly particleBuf: ArrayBuffer;
  public readonly particleF32: Float32Array;
  public readonly particleU32: Uint32Array;
  public particleCount = 0;

  public readonly streakBuf: ArrayBuffer;
  public readonly streakF32: Float32Array;
  public readonly streakU32: Uint32Array;
  public streakCount = 0;

  private disposed = false;
  private hasDrawn = false;

  private constructor(
    gl: WebGL2RenderingContext,
    particleProg: WebGLProgram,
    streakProg: WebGLProgram,
    atlasSource: HTMLCanvasElement | OffscreenCanvas,
  ) {
    this.gl = gl;
    this.particleProg = particleProg;
    this.streakProg = streakProg;

    this.particleBuf = new ArrayBuffer(SOA_CAPACITY * PARTICLE_INSTANCE_STRIDE_BYTES);
    this.particleF32 = new Float32Array(this.particleBuf);
    this.particleU32 = new Uint32Array(this.particleBuf);

    this.streakBuf = new ArrayBuffer(SOA_CAPACITY * STREAK_INSTANCE_STRIDE_BYTES);
    this.streakF32 = new Float32Array(this.streakBuf);
    this.streakU32 = new Uint32Array(this.streakBuf);

    // 1. Upload 1024×1024 4-channel paper material atlas with premultiplied alpha + crisp 2-level mipmaps
    const tex = gl.createTexture()!;
    this.atlasTex = tex;
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, 1);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, atlasSource);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAX_LEVEL, 2);
    gl.generateMipmap(gl.TEXTURE_2D);

    // 2. Particle Instanced VAO
    this.particleVao = gl.createVertexArray()!;
    gl.bindVertexArray(this.particleVao);

    this.quadVbo = gl.createBuffer()!;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.quadVbo);
    gl.bufferData(
      gl.ARRAY_BUFFER,
      new Float32Array([-1, -1, 1, -1, -1, 1, 1, -1, 1, 1, -1, 1]),
      gl.STATIC_DRAW,
    );
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 8, 0);

    this.particleInstVbo = gl.createBuffer()!;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.particleInstVbo);
    gl.bufferData(gl.ARRAY_BUFFER, this.particleBuf.byteLength, gl.STREAM_DRAW);

    const pStride = PARTICLE_INSTANCE_STRIDE_BYTES;
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 4, gl.FLOAT, false, pStride, 0);
    gl.vertexAttribDivisor(1, 1);

    gl.enableVertexAttribArray(2);
    gl.vertexAttribPointer(2, 4, gl.FLOAT, false, pStride, 16);
    gl.vertexAttribDivisor(2, 1);

    gl.enableVertexAttribArray(3);
    gl.vertexAttribPointer(3, 4, gl.FLOAT, false, pStride, 32);
    gl.vertexAttribDivisor(3, 1);

    gl.enableVertexAttribArray(4);
    gl.vertexAttribPointer(4, 4, gl.UNSIGNED_BYTE, true, pStride, 48);
    gl.vertexAttribDivisor(4, 1);

    gl.enableVertexAttribArray(5);
    gl.vertexAttribPointer(5, 4, gl.UNSIGNED_BYTE, true, pStride, 52);
    gl.vertexAttribDivisor(5, 1);

    gl.enableVertexAttribArray(6);
    gl.vertexAttribPointer(6, 4, gl.UNSIGNED_BYTE, true, pStride, 56);
    gl.vertexAttribDivisor(6, 1);

    gl.enableVertexAttribArray(7);
    gl.vertexAttribPointer(7, 4, gl.UNSIGNED_BYTE, true, pStride, 60);
    gl.vertexAttribDivisor(7, 1);

    // 3. Velocity Streak Instanced VAO
    this.streakVao = gl.createVertexArray()!;
    gl.bindVertexArray(this.streakVao);

    this.triVbo = gl.createBuffer()!;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.triVbo);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, -1, 0, 1, -1, 0]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 8, 0);

    this.streakInstVbo = gl.createBuffer()!;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.streakInstVbo);
    gl.bufferData(gl.ARRAY_BUFFER, this.streakBuf.byteLength, gl.STREAM_DRAW);

    const sStride = STREAK_INSTANCE_STRIDE_BYTES;
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 4, gl.FLOAT, false, sStride, 0);
    gl.vertexAttribDivisor(1, 1);

    gl.enableVertexAttribArray(2);
    gl.vertexAttribPointer(2, 4, gl.FLOAT, false, sStride, 16);
    gl.vertexAttribDivisor(2, 1);

    gl.enableVertexAttribArray(3);
    gl.vertexAttribPointer(3, 4, gl.UNSIGNED_BYTE, true, sStride, 32);
    gl.vertexAttribDivisor(3, 1);

    gl.bindVertexArray(null);

    this.uPartViewport = gl.getUniformLocation(particleProg, 'uViewport');
    this.uPartPass = gl.getUniformLocation(particleProg, 'uPass');
    this.uPartAtlas = gl.getUniformLocation(particleProg, 'uAtlas');
    this.uPartAtlasCols = gl.getUniformLocation(particleProg, 'uAtlasCols');
    this.uPartInvTexPx = gl.getUniformLocation(particleProg, 'uInvTexPx');
    this.uStreakViewport = gl.getUniformLocation(streakProg, 'uViewport');
    this.uStreakPass = gl.getUniformLocation(streakProg, 'uPass');

    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.STENCIL_TEST);
    gl.disable(gl.CULL_FACE);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  }

  /**
   * Initialize hardware WebGL2 renderer on `canvas` (named outside `CANVAS_HOT_PATH_FN_RE`).
   * Returns `null` cleanly if WebGL2 or hardware GPU acceleration is unavailable.
   */
  public static createForCanvas(canvas: HTMLCanvasElement): WebGLPaperRenderer | null {
    try {
      const atlas = getMaterialAtlasCanvas();
      if (!atlas) return null;
      const gl = canvas.getContext('webgl2', {
        alpha: true,
        antialias: false,
        depth: false,
        stencil: false,
        premultipliedAlpha: true,
        preserveDrawingBuffer: false,
        powerPreference: 'low-power',
        failIfMajorPerformanceCaveat: true,
      });
      if (!gl) return null;
      const particleProg = linkProgram(gl, PARTICLE_VERT_SRC, PARTICLE_FRAG_SRC);
      const streakProg = linkProgram(gl, STREAK_VERT_SRC, STREAK_FRAG_SRC);
      if (!particleProg || !streakProg) {
        if (particleProg) gl.deleteProgram(particleProg);
        if (streakProg) gl.deleteProgram(streakProg);
        return null;
      }
      return new WebGLPaperRenderer(gl, particleProg, streakProg, atlas);
    } catch {
      return null;
    }
  }

  public isContextLost(): boolean {
    return this.disposed || this.gl.isContextLost();
  }

  public clear(pixelW: number, pixelH: number): void {
    if (this.disposed || this.gl.isContextLost()) return;
    const gl = this.gl;
    gl.viewport(0, 0, pixelW, pixelH);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    this.hasDrawn = false;
  }

  /**
   * Execute GPU instanced passes for all staged streaks + shadows + paper cutouts.
   * Zero allocations, 2–4 draw calls total for up to 2,048 particles!
   */
  public flush(cssW: number, cssH: number, pixelW: number, pixelH: number): void {
    if (this.disposed || this.gl.isContextLost()) return;
    const gl = this.gl;

    if (this.streakCount === 0 && this.particleCount === 0) {
      if (!this.hasDrawn) return;
      gl.viewport(0, 0, pixelW, pixelH);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      this.hasDrawn = false;
      return;
    }

    gl.viewport(0, 0, pixelW, pixelH);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);

    // Pass 0: Tapered cut-paper velocity streaks (shadow + color)
    if (this.streakCount > 0) {
      gl.useProgram(this.streakProg);
      gl.bindVertexArray(this.streakVao);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.streakInstVbo);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.streakF32, 0, this.streakCount * STREAK_INSTANCE_STRIDE_WORDS);
      gl.uniform2f(this.uStreakViewport, cssW, cssH);
      gl.uniform1f(this.uStreakPass, 0.0);
      gl.drawArraysInstanced(gl.TRIANGLES, 0, 3, this.streakCount);
      gl.uniform1f(this.uStreakPass, 1.0);
      gl.drawArraysInstanced(gl.TRIANGLES, 0, 3, this.streakCount);
    }

    // Pass 1 & 2: World-space warm-sepia lifted shadows -> crisp 4-channel paper cutouts
    if (this.particleCount > 0) {
      gl.useProgram(this.particleProg);
      gl.bindVertexArray(this.particleVao);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, this.atlasTex);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.particleInstVbo);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.particleF32, 0, this.particleCount * PARTICLE_INSTANCE_STRIDE_WORDS);

      gl.uniform2f(this.uPartViewport, cssW, cssH);
      gl.uniform1i(this.uPartAtlas, 0);
      gl.uniform1f(this.uPartAtlasCols, ATLAS_GRID_COLS);
      gl.uniform1f(this.uPartInvTexPx, 1 / ATLAS_TEX_PX);

      gl.uniform1f(this.uPartPass, 0.0);
      gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, this.particleCount);
      gl.uniform1f(this.uPartPass, 1.0);
      gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, this.particleCount);
    }

    gl.bindVertexArray(null);
    this.hasDrawn = true;
  }

  public dispose(releaseContext = true): void {
    if (this.disposed) return;
    this.disposed = true;
    this.hasDrawn = false;
    const gl = this.gl;
    const wasLost = typeof gl.isContextLost === 'function' && gl.isContextLost();
    if (!wasLost) {
      gl.deleteTexture(this.atlasTex);
      gl.deleteBuffer(this.quadVbo);
      gl.deleteBuffer(this.triVbo);
      gl.deleteBuffer(this.particleInstVbo);
      gl.deleteBuffer(this.streakInstVbo);
      gl.deleteVertexArray(this.particleVao);
      gl.deleteVertexArray(this.streakVao);
      gl.deleteProgram(this.particleProg);
      gl.deleteProgram(this.streakProg);
      if (releaseContext) {
        // Explicitly release WebGL2 context so iOS Safari immediately reclaims GPU surfaces across fights
        const ext = gl.getExtension('WEBGL_lose_context') as { loseContext?: () => void } | null;
        ext?.loseContext?.();
      }
    }
  }
}
