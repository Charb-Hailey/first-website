/**
 * A small WebGL microscope for the simulated specimen.
 *
 * Cells are pre-drawn once into an atlas whose red, green and blue channels hold the three stains
 * (nucleus, actin, mitochondria) as raw intensities. Every frame:
 *   1. Two focal planes are drawn additively into their own buffers (a near plane and a deeper one).
 *   2. Each plane is blurred twice at quarter resolution; mixing sharp → soft → softer by distance
 *      from the focal plane gives depth of field, and the softest level doubles as bloom.
 *   3. A composite pass maps channel intensities to light:
 *        dark field   emission colors, filmic tone curve, bloom, per-channel chromatic aberration,
 *                     shot noise and an eyepiece vignette;
 *        brightfield  Beer–Lambert absorption with real stain optical-density vectors (H&E), so
 *                     overlapping stain darkens the way it does on a slide.
 *   A coarse bleach map (the FRAP effect) and channel switches are applied in the same pass.
 */

export type SpecimenLook = "fluor" | "stain";

export type SpecimenSprite = {
  /** Atlas uv rectangle. */
  u0: number;
  v0: number;
  u1: number;
  v1: number;
};

export type SpecimenCell = {
  x: number;
  y: number;
  rot: number;
  scale: number;
  sprite: number;
  plane: 0 | 1;
  gain: number;
};

export type SpecimenFrame = {
  width: number; // css px
  height: number;
  dpr: number;
  cells: SpecimenCell[];
  spritePx: number; // css px side of a sprite at scale 1
  focus: number; // 0 = near plane sharp, 1 = deep plane sharp
  channels: [number, number, number];
  bleach: Float32Array | null;
  bleachW: number;
  bleachH: number;
  /** css px per bleach-map cell */
  bleachCell: number;
  time: number;
  look: SpecimenLook;
  paper: [number, number, number];
  image: { scale: number } | null;
};

const QUAD_VS = `
attribute vec2 aP;
varying vec2 vUv;
void main() {
  vUv = aP * 0.5 + 0.5;
  gl_Position = vec4(aP, 0.0, 1.0);
}`;

const SPRITE_VS = `
attribute vec2 aPos;
attribute vec2 aUv;
attribute float aGain;
uniform vec2 uRes;
varying vec2 vUv;
varying float vGain;
void main() {
  vUv = aUv;
  vGain = aGain;
  vec2 c = aPos / uRes * 2.0 - 1.0;
  gl_Position = vec4(c.x, -c.y, 0.0, 1.0);
}`;

const SPRITE_FS = `
precision mediump float;
uniform sampler2D uAtlas;
varying vec2 vUv;
varying float vGain;
void main() {
  gl_FragColor = vec4(texture2D(uAtlas, vUv).rgb * vGain, 1.0);
}`;

// Separable 9-tap Gaussian using linear-sampling offsets.
const BLUR_FS = `
precision mediump float;
uniform sampler2D uTex;
uniform vec2 uDir;
varying vec2 vUv;
void main() {
  vec3 s = texture2D(uTex, vUv).rgb * 0.2270270270;
  s += texture2D(uTex, vUv + uDir * 1.3846153846).rgb * 0.3162162162;
  s += texture2D(uTex, vUv - uDir * 1.3846153846).rgb * 0.3162162162;
  s += texture2D(uTex, vUv + uDir * 3.2307692308).rgb * 0.0702702703;
  s += texture2D(uTex, vUv - uDir * 3.2307692308).rgb * 0.0702702703;
  gl_FragColor = vec4(s, 1.0);
}`;

const COMPOSITE_FS = `
precision highp float;
varying vec2 vUv;
uniform sampler2D uA;
uniform sampler2D uA1;
uniform sampler2D uA2;
uniform sampler2D uB;
uniform sampler2D uB1;
uniform sampler2D uB2;
uniform sampler2D uBleach;
uniform sampler2D uImage;
uniform float uDA;
uniform float uDB;
uniform float uGainB;
uniform float uTime;
uniform float uStain;
uniform float uHasImage;
uniform float uImageScale;
uniform vec2 uImageAspect;
uniform vec3 uOn;
uniform vec3 uC0;
uniform vec3 uC1;
uniform vec3 uC2;
uniform vec3 uPaper;
uniform vec2 uRes;
uniform vec2 uBleachScale;

vec3 level(sampler2D s0, sampler2D s1, sampler2D s2, vec2 uv, float d) {
  vec3 a = texture2D(s0, uv).rgb;
  vec3 b = texture2D(s1, uv).rgb;
  vec3 c = texture2D(s2, uv).rgb;
  return d < 0.5 ? mix(a, b, d * 2.0) : mix(b, c, d * 2.0 - 1.0);
}

// Each stain is sampled at a slightly different radial scale: lateral chromatic aberration,
// the small misregistration between channels every real widefield image has toward its edges.
vec3 stack(vec2 uv, float ca) {
  vec2 d = uv - 0.5;
  vec2 u0 = 0.5 + d * (1.0 + ca);
  vec2 u2 = 0.5 + d * (1.0 - ca);
  vec3 near = vec3(
    level(uA, uA1, uA2, u0, uDA).r,
    level(uA, uA1, uA2, uv, uDA).g,
    level(uA, uA1, uA2, u2, uDA).b);
  vec3 deep = vec3(
    level(uB, uB1, uB2, u0, uDB).r,
    level(uB, uB1, uB2, uv, uDB).g,
    level(uB, uB1, uB2, u2, uDB).b);
  return near + deep * uGainB;
}

float hash(vec2 p) {
  return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453);
}

void main() {
  vec2 uv = vUv;
  vec2 c = uv - 0.5;
  c.x *= uRes.x / uRes.y;
  float r2 = dot(c, c);
  float ca = 0.0035 * r2;

  vec3 ch;
  vec3 glow;
  if (uHasImage > 0.5) {
    vec2 iuv = (uv - 0.5) * uImageAspect / uImageScale + 0.5;
    iuv.y = 1.0 - iuv.y;
    ch = texture2D(uImage, iuv).rgb;
    glow = vec3(0.0);
  } else {
    ch = stack(uv, ca) * uOn;
    glow = (texture2D(uA2, uv).rgb + texture2D(uB2, uv).rgb * uGainB) * uOn;
  }

  float bleach = texture2D(uBleach, vec2(uv.x, 1.0 - uv.y) * uBleachScale).r;
  ch *= 1.0 - bleach * 0.94;
  glow *= 1.0 - bleach * 0.8;

  vec3 col;
  float n = hash(gl_FragCoord.xy + fract(uTime * 7.31) * vec2(113.0, 71.0)) - 0.5;
  if (uStain > 0.5) {
    // Optical densities (Ruifrok & Johnston): hematoxylin, eosin. Light that survives the stain.
    vec3 hem = vec3(0.65, 0.70, 0.29);
    vec3 eos = vec3(0.07, 0.99, 0.11);
    vec3 od = ch.r * hem * 2.1 + ch.g * eos * 0.75 + ch.b * eos * 1.25;
    col = uPaper * exp(-od);
    col *= 1.0 - smoothstep(0.35, 1.4, r2 * 2.0) * 0.07;
    col += n * 0.012;
  } else {
    if (uHasImage > 0.5) {
      col = ch;
    } else {
      col = ch.r * uC0 + ch.g * uC1 + ch.b * uC2;
      col += (glow.r * uC0 + glow.g * uC1 + glow.b * uC2) * 0.7;
    }
    col = 1.0 - exp(-col * 2.3);
    // Shot noise grows with signal; a faint floor of read noise sits on the black.
    col += n * (0.018 + 0.05 * max(max(col.r, col.g), col.b));
    col += 0.006;
    col *= 1.0 - smoothstep(0.3, 1.5, r2 * 1.8) * 0.5;
  }
  gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
}`;

type Target = { fb: WebGLFramebuffer; tex: WebGLTexture; w: number; h: number };

function compile(gl: WebGLRenderingContext, type: number, src: string) {
  const sh = gl.createShader(type)!;
  gl.shaderSource(sh, src);
  gl.compileShader(sh);
  if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
    const log = gl.getShaderInfoLog(sh);
    gl.deleteShader(sh);
    throw new Error(`Shader compile failed: ${log}`);
  }
  return sh;
}

function program(gl: WebGLRenderingContext, vs: string, fs: string) {
  const p = gl.createProgram()!;
  gl.attachShader(p, compile(gl, gl.VERTEX_SHADER, vs));
  gl.attachShader(p, compile(gl, gl.FRAGMENT_SHADER, fs));
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(`Program link failed: ${gl.getProgramInfoLog(p)}`);
  return p;
}

function texture(gl: WebGLRenderingContext) {
  const t = gl.createTexture()!;
  gl.bindTexture(gl.TEXTURE_2D, t);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  return t;
}

export class SpecimenRenderer {
  private gl: WebGLRenderingContext;
  private quad: WebGLBuffer;
  private spriteBuf: WebGLBuffer;
  private pSprite: WebGLProgram;
  private pBlur: WebGLProgram;
  private pComp: WebGLProgram;
  private atlas: WebGLTexture;
  private bleachTex: WebGLTexture;
  private imageTex: WebGLTexture;
  private hasImage = false;
  private imageAspect = 1;
  private sprites: SpecimenSprite[];
  private targets: Record<string, Target> = {};
  private size = { w: 0, h: 0 };
  private verts = new Float32Array(0);
  private loc: Record<string, WebGLUniformLocation | null> = {};

  constructor(
    private canvas: HTMLCanvasElement,
    atlasCanvas: HTMLCanvasElement,
    sprites: SpecimenSprite[],
  ) {
    const gl = canvas.getContext("webgl", { antialias: false, alpha: false, premultipliedAlpha: false, preserveDrawingBuffer: true });
    if (!gl) throw new Error("WebGL unavailable");
    this.gl = gl;
    this.sprites = sprites;

    this.quad = gl.createBuffer()!;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.quad);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]), gl.STATIC_DRAW);
    this.spriteBuf = gl.createBuffer()!;

    this.pSprite = program(gl, SPRITE_VS, SPRITE_FS);
    this.pBlur = program(gl, QUAD_VS, BLUR_FS);
    this.pComp = program(gl, QUAD_VS, COMPOSITE_FS);

    this.atlas = texture(gl);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, atlasCanvas);

    this.bleachTex = texture(gl);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.LUMINANCE, 1, 1, 0, gl.LUMINANCE, gl.UNSIGNED_BYTE, new Uint8Array([0]));
    this.imageTex = texture(gl);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([0, 0, 0, 255]));

    const names = [
      "uA", "uA1", "uA2", "uB", "uB1", "uB2", "uBleach", "uImage", "uDA", "uDB", "uGainB", "uTime", "uStain",
      "uHasImage", "uImageScale", "uImageAspect", "uOn", "uC0", "uC1", "uC2", "uPaper", "uRes", "uBleachScale",
    ];
    for (const n of names) this.loc[n] = gl.getUniformLocation(this.pComp, n);
  }

  setImage(img: HTMLImageElement | null) {
    const gl = this.gl;
    gl.bindTexture(gl.TEXTURE_2D, this.imageTex);
    if (img && img.naturalWidth) {
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
      this.hasImage = true;
      this.imageAspect = img.naturalWidth / img.naturalHeight;
    } else {
      this.hasImage = false;
    }
  }

  private target(name: string, w: number, h: number): Target {
    const gl = this.gl;
    const old = this.targets[name];
    if (old && old.w === w && old.h === h) return old;
    if (old) {
      gl.deleteFramebuffer(old.fb);
      gl.deleteTexture(old.tex);
    }
    const tex = texture(gl);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    const fb = gl.createFramebuffer()!;
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    const t = { fb, tex, w, h };
    this.targets[name] = t;
    return t;
  }

  private bindQuad(p: WebGLProgram) {
    const gl = this.gl;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.quad);
    const a = gl.getAttribLocation(p, "aP");
    gl.enableVertexAttribArray(a);
    gl.vertexAttribPointer(a, 2, gl.FLOAT, false, 0, 0);
  }

  private blur(src: Target, tmp: Target, dst: Target, radius: number) {
    const gl = this.gl;
    gl.useProgram(this.pBlur);
    this.bindQuad(this.pBlur);
    const uTex = gl.getUniformLocation(this.pBlur, "uTex");
    const uDir = gl.getUniformLocation(this.pBlur, "uDir");
    gl.activeTexture(gl.TEXTURE0);
    gl.uniform1i(uTex, 0);
    gl.bindFramebuffer(gl.FRAMEBUFFER, tmp.fb);
    gl.viewport(0, 0, tmp.w, tmp.h);
    gl.bindTexture(gl.TEXTURE_2D, src.tex);
    gl.uniform2f(uDir, radius / tmp.w, 0);
    gl.drawArrays(gl.TRIANGLES, 0, 6);
    gl.bindFramebuffer(gl.FRAMEBUFFER, dst.fb);
    gl.viewport(0, 0, dst.w, dst.h);
    gl.bindTexture(gl.TEXTURE_2D, tmp.tex);
    gl.uniform2f(uDir, 0, radius / dst.h);
    gl.drawArrays(gl.TRIANGLES, 0, 6);
  }

  private drawPlane(f: SpecimenFrame, plane: 0 | 1, dst: Target) {
    const gl = this.gl;
    const list = f.cells.filter((c) => c.plane === plane);
    const need = list.length * 6 * 5;
    if (this.verts.length < need) this.verts = new Float32Array(need);
    const v = this.verts;
    let o = 0;
    for (const c of list) {
      const s = this.sprites[c.sprite];
      const h = (f.spritePx * c.scale) / 2;
      const cos = Math.cos(c.rot) * h;
      const sin = Math.sin(c.rot) * h;
      // corners: (-1,-1) (1,-1) (-1,1) (1,1)
      const pts = [
        [c.x - cos + sin, c.y - sin - cos, s.u0, s.v0],
        [c.x + cos + sin, c.y + sin - cos, s.u1, s.v0],
        [c.x - cos - sin, c.y - sin + cos, s.u0, s.v1],
        [c.x + cos - sin, c.y + sin + cos, s.u1, s.v1],
      ];
      for (const i of [0, 1, 2, 2, 1, 3]) {
        v[o++] = pts[i][0];
        v[o++] = pts[i][1];
        v[o++] = pts[i][2];
        v[o++] = pts[i][3];
        v[o++] = c.gain;
      }
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, dst.fb);
    gl.viewport(0, 0, dst.w, dst.h);
    gl.clearColor(0, 0, 0, 1);
    gl.clear(gl.COLOR_BUFFER_BIT);
    if (!list.length) return;
    gl.useProgram(this.pSprite);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.spriteBuf);
    gl.bufferData(gl.ARRAY_BUFFER, v.subarray(0, o), gl.DYNAMIC_DRAW);
    const aPos = gl.getAttribLocation(this.pSprite, "aPos");
    const aUv = gl.getAttribLocation(this.pSprite, "aUv");
    const aGain = gl.getAttribLocation(this.pSprite, "aGain");
    gl.enableVertexAttribArray(aPos);
    gl.enableVertexAttribArray(aUv);
    gl.enableVertexAttribArray(aGain);
    gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 20, 0);
    gl.vertexAttribPointer(aUv, 2, gl.FLOAT, false, 20, 8);
    gl.vertexAttribPointer(aGain, 1, gl.FLOAT, false, 20, 16);
    gl.uniform2f(gl.getUniformLocation(this.pSprite, "uRes"), f.width, f.height);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.atlas);
    gl.uniform1i(gl.getUniformLocation(this.pSprite, "uAtlas"), 0);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE);
    gl.drawArrays(gl.TRIANGLES, 0, o / 5);
    gl.disable(gl.BLEND);
    gl.disableVertexAttribArray(aPos);
    gl.disableVertexAttribArray(aUv);
    gl.disableVertexAttribArray(aGain);
  }

  render(f: SpecimenFrame) {
    const gl = this.gl;
    const W = Math.max(1, Math.round(f.width * f.dpr));
    const H = Math.max(1, Math.round(f.height * f.dpr));
    if (this.size.w !== W || this.size.h !== H) {
      this.canvas.width = W;
      this.canvas.height = H;
      this.size = { w: W, h: H };
    }
    // Mid blur at half resolution, wide blur at quarter: several small passes, never one huge one,
    // so out-of-focus cells stay round and smooth instead of streaky.
    const hw = Math.max(1, Math.round(W / 2));
    const hh = Math.max(1, Math.round(H / 2));
    const qw = Math.max(1, Math.round(W / 4));
    const qh = Math.max(1, Math.round(H / 4));
    const A = this.target("A", W, H);
    const B = this.target("B", W, H);
    const th = this.target("th", hw, hh);
    const th2 = this.target("th2", hw, hh);
    const tq = this.target("tq", qw, qh);
    const tq2 = this.target("tq2", qw, qh);
    const a1 = this.target("a1", hw, hh);
    const a2 = this.target("a2", qw, qh);
    const b1 = this.target("b1", hw, hh);
    const b2 = this.target("b2", qw, qh);

    if (!this.hasImage || !f.image) {
      this.drawPlane(f, 0, A);
      this.drawPlane(f, 1, B);
      for (const [src, mid, wide] of [
        [A, a1, a2],
        [B, b1, b2],
      ] as const) {
        this.blur(src, th, th2, 1.0);
        this.blur(th2, th, mid, 1.4);
        this.blur(mid, tq, tq2, 1.2);
        this.blur(tq2, tq, wide, 1.6);
        this.blur(wide, tq, tq2, 2.0);
        this.blur(tq2, tq, wide, 2.4);
      }
    }

    if (f.bleach) {
      gl.bindTexture(gl.TEXTURE_2D, this.bleachTex);
      const bytes = new Uint8Array(f.bleachW * f.bleachH);
      for (let i = 0; i < bytes.length; i++) bytes[i] = Math.min(255, f.bleach[i] * 255);
      gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.LUMINANCE, f.bleachW, f.bleachH, 0, gl.LUMINANCE, gl.UNSIGNED_BYTE, bytes);
    }

    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, W, H);
    gl.useProgram(this.pComp);
    this.bindQuad(this.pComp);
    const units: [string, WebGLTexture][] = [
      ["uA", A.tex],
      ["uA1", a1.tex],
      ["uA2", a2.tex],
      ["uB", B.tex],
      ["uB1", b1.tex],
      ["uB2", b2.tex],
      ["uBleach", this.bleachTex],
      ["uImage", this.imageTex],
    ];
    units.forEach(([name, tex], i) => {
      gl.activeTexture(gl.TEXTURE0 + i);
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.uniform1i(this.loc[name], i);
    });
    const dA = Math.min(1, Math.abs(f.focus - 0) * 1.55);
    const dB = Math.min(1, Math.abs(f.focus - 1) * 1.55);
    gl.uniform1f(this.loc.uDA, dA);
    gl.uniform1f(this.loc.uDB, dB);
    gl.uniform1f(this.loc.uGainB, f.look === "stain" ? 0.55 : 0.5);
    gl.uniform1f(this.loc.uTime, f.time);
    gl.uniform1f(this.loc.uStain, f.look === "stain" ? 1 : 0);
    gl.uniform1f(this.loc.uHasImage, this.hasImage && f.image ? 1 : 0);
    gl.uniform1f(this.loc.uImageScale, f.image?.scale ?? 1);
    // cover-fit: scale uv so the image fills the canvas without distortion
    const canvasAspect = W / H;
    const ia = this.imageAspect;
    gl.uniform2f(this.loc.uImageAspect, canvasAspect > ia ? 1 : canvasAspect / ia, canvasAspect > ia ? ia / canvasAspect : 1);
    gl.uniform3f(this.loc.uOn, f.channels[0], f.channels[1], f.channels[2]);
    gl.uniform3f(this.loc.uC0, 0.22, 0.48, 1.0); // DAPI
    gl.uniform3f(this.loc.uC1, 0.16, 0.92, 0.42); // GFP / phalloidin-488
    gl.uniform3f(this.loc.uC2, 1.0, 0.26, 0.16); // MitoTracker red
    gl.uniform3f(this.loc.uPaper, f.paper[0], f.paper[1], f.paper[2]);
    gl.uniform2f(this.loc.uRes, W, H);
    gl.uniform2f(
      this.loc.uBleachScale,
      f.bleachW ? f.width / (f.bleachW * f.bleachCell) : 1,
      f.bleachH ? f.height / (f.bleachH * f.bleachCell) : 1,
    );
    gl.drawArrays(gl.TRIANGLES, 0, 6);
  }

  destroy() {
    const gl = this.gl;
    for (const t of Object.values(this.targets)) {
      gl.deleteFramebuffer(t.fb);
      gl.deleteTexture(t.tex);
    }
    gl.deleteTexture(this.atlas);
    gl.deleteTexture(this.bleachTex);
    gl.deleteTexture(this.imageTex);
    gl.deleteBuffer(this.quad);
    gl.deleteBuffer(this.spriteBuf);
    gl.deleteProgram(this.pSprite);
    gl.deleteProgram(this.pBlur);
    gl.deleteProgram(this.pComp);
  }
}
