// Claude Studio, world: draws a place baked from a film set (world/bake.py) in real time, on a PC or a phone.
// The set is one mesh and one atlas. Its light was worked out in Blender with every bounce, one layer a group of lamps, so
// a game turns each group up and down and shadows, bounces and glow through canvas follow. On top: a hand lantern, grass
// in the wind, a simulated flame, the panorama beyond, bloom and Blender's own film curve (AgX). See world/README.md.
import * as T from 'three';

const TIERS = { // blades of grass near, middle, far; atlas size; most pixels per point; antialiasing; bloom steps
  high: { grass: [110000, 76000, 36000], atlas: 4096, light: 2048, ratio: 2, msaa: 4, steps: 6, aniso: 8 },
  mid: { grass: [60000, 34000, 18000], atlas: 2048, light: 2048, ratio: 1.5, msaa: 4, steps: 5, aniso: 4 },
  low: { grass: [30000, 18000, 9000], atlas: 2048, light: 1024, ratio: 1, msaa: 2, steps: 5, aniso: 2 },
};

const COMMON = /* glsl */`
precision highp float; precision highp sampler2D;
uniform vec3 uEye, uFirePos, uSkyCol; uniform vec4 uLan; uniform float uTime, uSky, uMix, uFire, uWag, uFog, uLevel, uFeed, uNight;
uniform sampler2D tDusk, tDark; uniform vec4 uPano; uniform float uS; uniform vec3 uDay;
const vec3 FIRE = vec3(1., .42, .13), WAG = vec3(1., .5, .18), LAN = vec3(1., .56, .24);
vec3 cube(vec3 v) { return v * v * v; }
vec2 panoUv(vec3 d) { float la = degrees(asin(clamp(d.z, -1., 1.))); return vec2(.5 + atan(d.x, d.y) / 6.2831853, clamp((uPano.y - la) / (uPano.y - uPano.x), .001, .999)); }
vec3 pano(vec3 d, float lod) { vec2 u = panoUv(d); if (uMix <= 0.) return cube(textureLod(tDusk, u, lod).rgb) * uPano.z * uDay; if (uMix >= 1.) return cube(textureLod(tDark, u, lod).rgb) * uPano.w * uNight; return mix(cube(textureLod(tDusk, u, lod).rgb) * uPano.z * uDay, cube(textureLod(tDark, u, lod).rgb) * uPano.w * uNight, uMix); }
float spec(vec3 N, vec3 V, vec3 L, float r) { vec3 H = normalize(V + L); float a = max(.03, r * r), a2 = a * a, nh = max(dot(N, H), 0.), nl = max(dot(N, L), 0.), nv = max(dot(N, V), .05), d = nh * nh * (a2 - 1.) + 1.; return a2 / (d * d) * nl / (4. * mix(nl * nv * 2. + .05, nl + nv, .5 * a + .25)); }
// Matte things (earth): light only, no shine, no reflection.
vec3 matte(vec3 P, vec3 N, vec3 G, vec3 alb, vec3 l) { vec3 up = vec3(.249, .449, .858), Lf = normalize(uFirePos - P), L = uLan.xyz - P; float d2 = dot(L, L);
  return alb * (uSkyCol * uDay * l.x * uSky * clamp((.6 + .4 * dot(N, up)) / (.6 + .4 * dot(G, up)), .35, 1.9) + FIRE * l.y * uFire * clamp((.3 + max(dot(N, Lf), 0.)) / (.3 + max(dot(G, Lf), 0.)), .3, 2.2) + WAG * l.z * uWag + LAN * uLan.w / (39.5 * (d2 + .03)) * max((dot(N, L / sqrt(d2)) + .1) / 1.1, 0.)); }
// l: the three baked layers here. N: the fine surface; G: the shape under it.
vec3 lit(vec3 P, vec3 N, vec3 G, vec3 alb, float ro, float me, vec3 l, float wrap) {
  vec3 V = normalize(uEye - P), up = normalize(vec3(.25, .45, .86)), F = uFirePos - P; float fd2 = dot(F, F) + .02; vec3 Lf = F / sqrt(fd2);
  vec3 e = uSkyCol * uDay * l.x * uSky * clamp((.6 + .4 * dot(N, up)) / (.6 + .4 * dot(G, up)), .35, 1.9);
  e += FIRE * l.y * uFire * clamp((.3 + max(dot(N, Lf), 0.)) / (.3 + max(dot(G, Lf), 0.)), .3, 2.2) + WAG * l.z * uWag;
  vec3 L = uLan.xyz - P; float d2 = dot(L, L); L /= sqrt(d2); float lan = uLan.w / (39.5 * (d2 + .03));
  e += LAN * lan * max((dot(N, L) + wrap) / (1. + wrap), 0.);
  vec3 f0 = mix(vec3(.04), alb, me), c = alb * (1. - me) * e;
  float full = 170. / (39.5 * fd2), seen = clamp(l.y / (full * max(dot(G, Lf), .08) + .004), 0., 1.);
  c += f0 * (FIRE * spec(N, V, Lf, ro) * full * uFire * seen + LAN * spec(N, V, L, ro) * lan) * 3.14;
  if (ro > .82 && me < .1) return c; float fr = pow(clamp(1. - dot(N, V), 0., 1.), 5.) * (1. - ro * .8); c += (f0 + (1. - f0) * fr) * pano(normalize(reflect(-V, N) + vec3(0., 0., .02)), 2. + ro * 5.) * uSky * clamp(l.x / .2, 0., 1.) * .9;
  return c;
}
vec4 mist(vec3 P) { vec3 d = P - uEye; float r = length(d); vec3 dir = d / r; dir.z = max(dir.z, .015); return vec4(mix(pano(normalize(dir), 4.), vec3(.0010, .0013, .0016), uMix), 1. - exp(-r * r * uFog * uFog - r * uFog * .25)); }
vec3 air(vec3 c, vec3 P) { vec3 d = P - uEye; float r = length(d); vec3 dir = d / r; dir.z = max(dir.z, .015); return mix(c, mix(pano(normalize(dir), 4.), vec3(.0010, .0013, .0016), uMix), 1. - exp(-r * r * uFog * uFog - r * uFog * .25)); }
`;
const GROUND = /* glsl */`
uniform sampler2D tHeight, tGrass, tGLight; uniform vec3 uTops;
vec2 gUv(vec2 p) { return vec2(p.x / uS + .5, .5 - p.y / uS); }
float gH(vec2 p) { return textureLod(tHeight, gUv(p), 0.).r; }
vec3 gL(vec2 p) { return cube(textureLod(tGLight, gUv(p), 0.).rgb) * uTops; }
`;

export async function createWorld({ canvas, load, tier = 'high', test = false }) {
  const Q = { ...TIERS[tier] }, A = JSON.parse(await (await load('assets.json')).text()), S = A.place.SIZE;
  const gl = new T.WebGLRenderer({ canvas, antialias: false, alpha: false, powerPreference: 'high-performance', preserveDrawingBuffer: test });
  gl.autoClear = false; gl.outputColorSpace = T.LinearSRGBColorSpace; gl.toneMapping = T.NoToneMapping; gl.sortObjects = true;
  Q.aniso = Math.min(Q.aniso, gl.capabilities.getMaxAnisotropy());

  // ---- pictures
  const image = async n => createImageBitmap(await (await load(n + '.webp')).blob(), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
  const finish = (t, wrap) => { t.flipY = false; t.wrapS = t.wrapT = wrap ? T.RepeatWrapping : T.ClampToEdgeWrapping; t.generateMipmaps = true; t.minFilter = T.LinearMipmapLinearFilter; t.magFilter = T.LinearFilter; t.anisotropy = Q.aniso; t.needsUpdate = true; return t; };
  const fit = (bmp, most) => { if (bmp.width <= most) return bmp; const c = new OffscreenCanvas(most, Math.round(bmp.height * most / bmp.width)), x = c.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(bmp, 0, 0, c.width, c.height); return c; };
  async function colour(n, { most = 8192, srgb = true, wrap = false } = {}) { const t = new T.Texture(fit(await image(n), most)); t.colorSpace = srgb ? T.SRGBColorSpace : T.NoColorSpace; return finish(t, wrap); }
  async function planes(n, { most = 4096, wrap = false } = {}) { // grey planes stacked in one picture, back to r, g, b, a
    const b = await image(n), k = A.tex[n].planes, h0 = b.height / k, w = Math.min(most, b.width), h = Math.round(h0 * w / b.width), c = new OffscreenCanvas(w, h), x = c.getContext('2d', { willReadFrequently: true }), out = new Uint8Array(w * h * 4).fill(255); x.imageSmoothingQuality = 'high';
    for (let p = 0; p < k; p++) { x.drawImage(b, 0, p * h0, b.width, h0, 0, 0, w, h); const d = x.getImageData(0, 0, w, h).data; for (let i = 0, j = p; i < d.length; i += 4, j += 4) out[j] = d[i]; }
    b.close(); return finish(new T.DataTexture(out, w, h, T.RGBAFormat), wrap);
  }
  const bin = await (await load('geo.bin')).arrayBuffer(), TYPES = { uint16: Uint16Array, int8: Int8Array, uint8: Uint8Array, uint32: Uint32Array };
  const [setColor, setSurf, setLight, gLight, gGrass, gColor, gSurf, dusk, dark, flame, stickColor, lanColor, lanSurf] = await Promise.all([
    colour('set_color', { most: Q.atlas }), planes('set_surface', { most: 2048 }), planes('set_light', { most: Q.light }), planes('ground_light', { most: Q.light }), colour('ground_grass', { srgb: false }), colour('ground_color', { wrap: true }), planes('ground_surface', { wrap: true }),
    colour('pano_dusk', { srgb: false, most: Q.atlas }), colour('pano_dark', { srgb: false, most: Q.atlas }), colour('flame', { srgb: false }), colour('stick_color'), colour('lantern_color'), planes('lantern_surface')]);
  for (const p of [dusk, dark]) p.wrapS = T.RepeatWrapping;
  const G = A.ground, H = new Uint16Array(bin, G.at, G.n * G.n), hTex = new T.DataTexture(Uint16Array.from(H, v => T.DataUtils.toHalfFloat(G.lo + v / 65535 * (G.hi - G.lo))), G.n, G.n, T.RedFormat, T.HalfFloatType);
  hTex.minFilter = hTex.magFilter = T.LinearFilter; hTex.needsUpdate = true;
  const height = (x, y) => { const u = Math.max(0, Math.min(G.n - 1.001, (x / S + .5) * G.n - .5)), v = Math.max(0, Math.min(G.n - 1.001, (.5 - y / S) * G.n - .5)), i = u | 0, j = v | 0, a = u - i, b = v - j, h = (p, q) => H[q * G.n + p]; return G.lo + (G.hi - G.lo) / 65535 * ((h(i, j) * (1 - a) + h(i + 1, j) * a) * (1 - b) + (h(i, j + 1) * (1 - a) + h(i + 1, j + 1) * a) * b); };

  // ---- what everything shares
  const FP = A.place.fire || [0, 0], U = {
    uEye: { value: new T.Vector3() }, uFirePos: { value: new T.Vector3(FP[0], FP[1], height(FP[0], FP[1]) + .55) }, uSkyCol: { value: new T.Vector3(...A.sky) }, uLan: { value: new T.Vector4(0, 0, 1, 0) }, uTime: { value: 0 },
    uSky: { value: 1 }, uDay: { value: new T.Vector3(1, 1, 1) }, uMix: { value: 0 }, uFire: { value: 1 }, uWag: { value: 1 }, uFog: { value: .004 }, uS: { value: S }, uPano: { value: new T.Vector4(A.tex.pano_dusk.lo, A.tex.pano_dusk.hi, A.tex.pano_dusk.top, A.tex.pano_dark.top) },
    tDusk: { value: dusk }, tDark: { value: dark }, tHeight: { value: hTex }, tGrass: { value: gGrass }, tGLight: { value: gLight }, uTops: { value: new T.Vector3(...A.tex.ground_light.tops) }, uFeed: { value: -99 }, uLevel: { value: 1 }, uNight: { value: .32 },
  };
  const mat = (vertex, fragment, uniforms = {}, o = {}) => new T.ShaderMaterial({ glslVersion: T.GLSL3, vertexShader: COMMON + vertex, fragmentShader: COMMON + 'out vec4 o;\n' + fragment, uniforms: { ...U, ...uniforms }, ...o });
  const scene = new T.Scene(), camera = new T.PerspectiveCamera(62, 1, .04, 400); camera.up.set(0, 0, 1); scene.matrixAutoUpdate = false;
  const shape = n => { const e = A.geo[n], g = new T.BufferGeometry(), at = (k, norm, type = T.BufferAttribute) => { const [o, t, s] = e[k]; return new type(new TYPES[t](bin, o, e.n * s), s, norm); };
    g.setAttribute('position', at('pos', true)); g.setAttribute('normal', at('nor', true)); g.setAttribute('uv', at('uv', true)); if (e.mat) g.setAttribute('mat', at('mat', true)); g.setIndex(new T.BufferAttribute(new TYPES[e.idx[1]](bin, e.idx[0], e.tris * 3), 1)); g.userData = { uLo: { value: new T.Vector3(...e.lo) }, uSize: { value: new T.Vector3(...e.size) } }; g.boundingSphere = new T.Sphere(new T.Vector3(), 1e5); return g; };
  const add = (g, m, order = 0) => { const o = new T.Mesh(g, m); o.frustumCulled = false; o.renderOrder = order; scene.add(o); return o; };

  // the set
  const setG = shape('set'); add(setG, mat(/* glsl */`uniform vec3 uLo, uSize; in vec4 mat; out vec3 P, G; out vec2 uvv; out vec2 M; out vec4 Fg;
    void main() { P = uLo + position.xyz * uSize; Fg = mist(P); G = normal; uvv = vec2(uv.x, 1. - uv.y); M = mat.xy; gl_Position = projectionMatrix * viewMatrix * vec4(P, 1.); }`, /* glsl */`
    uniform sampler2D tC, tN, tL, tP; uniform vec3 uT; uniform vec4 uP, uP2; in vec3 P, G; in vec2 uvv; in vec2 M; in vec4 Fg;
    void main() { vec3 a = texture(tC, uvv).rgb; vec4 s = texture(tN, uvv); vec3 g = normalize(G); if (!gl_FrontFacing) g = -g; vec3 n = normalize(s.xyz * 2. - 1. + g * .15); if (dot(n, g) < 0.) n = g; vec3 l = cube(texture(tL, uvv).rgb) * uT;
      if (uP2.w > 0.) { vec2 q = P.xy - uP.xy, ax = uP.zw; float along = dot(q, ax), off = dot(q, vec2(ax.y, -ax.x)); if (off > .1 && abs(along) < uP2.x && P.z > uP2.y && P.z < uP2.z) { float k = texture(tP, vec2(along / uP2.x * .5 + .5, 1. - (P.z - uP2.y) / (uP2.z - uP2.y))).r; a = mix(a, vec3(.050, .012, .008), k * uP2.w * (.72 + .28 * smoothstep(.2, .55, a.r))); } } /* (lettering painted on the cloth) */ l.y *= mix(.22, 1., smoothstep(.55, 1.5, distance(P.xy, uFirePos.xy)));
      vec3 c = lit(P, n, g, a, s.w, M.x, l, .12); float k = M.y * smoothstep(1.2, .1, distance(P.xy, uFirePos.xy)); c += vec3(1., .16, .02) * k * uFire * 9. * (.7 + .3 * sin(uTime * 3. + P.x * 90. + P.y * 70.)); o = vec4(mix(c, Fg.rgb, Fg.a), 1.); }`,
    { ...setG.userData, tC: { value: setColor }, tN: { value: setSurf }, tL: { value: setLight }, uT: { value: new T.Vector3(...A.tex.set_light.tops) }, tP: { value: null }, uP: { value: new T.Vector4() }, uP2: { value: new T.Vector4() } }, { side: T.DoubleSide }));

  // the ground: fine near the middle
  const n = 230, gp = new Float32Array((n + 1) ** 2 * 3), gi = []; for (let j = 0, k = 0; j <= n; j++) for (let i = 0; i <= n; i++) { const f = u => S / 2 * (.35 * u + .65 * u ** 3); gp[k++] = f(i / n * 2 - 1); gp[k++] = f(j / n * 2 - 1); gp[k++] = 0; if (i < n && j < n) { const a = j * (n + 1) + i; gi.push(a, a + 1, a + n + 2, a, a + n + 2, a + n + 1); } }
  const gg = new T.BufferGeometry(); gg.setAttribute('position', new T.BufferAttribute(gp, 3)); gg.setIndex(gi);
  add(gg, mat(GROUND + /* glsl */`out vec3 P, Gn; out vec4 Fg; void main() { P = vec3(position.xy, gH(position.xy)); float e = .14; Gn = normalize(vec3(gH(P.xy - vec2(e, 0.)) - gH(P.xy + vec2(e, 0.)), gH(P.xy - vec2(0., e)) - gH(P.xy + vec2(0., e)), 2. * e)); Fg = mist(P); gl_Position = projectionMatrix * viewMatrix * vec4(P, 1.); }`, GROUND + /* glsl */`
    uniform sampler2D tC, tN; uniform float uGain; in vec3 P, Gn; in vec4 Fg;
    void main() { vec3 g = normalize(Gn); vec2 u = vec2(P.x, -P.y) / 2.6, u2 = mat2(.8, .6, -.6, .8) * u * .37;
      float r = distance(P.xy, uEye.xy), far = smoothstep(6., 16., r); vec3 a = mix(texture(tC, u).rgb, texture(tC, u2).rgb, .35 + .4 * far) * uGain; vec4 s = mix(texture(tN, u), texture(tN, u2), .4);
      vec3 n = normalize(g + vec3(s.xy * 2. - 1., 0.) * (1. - far) * vec3(1., 1., 0.)); float gr = textureLod(tGrass, gUv(P.xy), 0.).r; a *= mix(1., .62, gr); a = mix(a, vec3(.085, .072, .033) * (.7 + a * 3.), (.35 + .65 * far) * gr * .85); a *= 1. - .35 * exp(-pow(distance(P.xy, uFirePos.xy) * 1.5, 2.));
      vec3 c = matte(P, n, g, a, gL(P.xy)); float edge = smoothstep(uS * .30, uS * .475, max(length(P.xy), r)); if (edge > 0.) { vec3 d = normalize(P - uEye); c = mix(c, pano(vec3(d.xy, min(d.z, -.028)), 0.) * mix(1., .12, uMix), edge); } o = vec4(mix(c, Fg.rgb, Fg.a), 1.); }`,
    { tC: { value: gColor }, tN: { value: gSurf }, uGain: { value: A.tex.ground_color.gain } }), 1);

  // the grass: three squares of blades that wrap round the eye, near ones thick and fine, far ones few and wide
  const blades = [];
  const rnd = (s => () => (s = Math.imul(s ^ s >>> 15, 2246822519) + 0x9e3779b9 | 0, (s >>> 0) / 4294967296))(7);
  [[10, 4, .0056, 9], [27, 3, .013, 8], [S * .92, 2, .055, 6]].forEach(([size, seg, wide, bunch], k) => {
    const count = Q.grass[k], g = new T.InstancedBufferGeometry(), v = [], ix = []; for (let i = 0; i < seg; i++) v.push(-1, i / seg, 0, 1, i / seg, 0); v.push(0, 1, 0); for (let i = 0; i < seg - 1; i++) { const b = i * 2; ix.push(b, b + 1, b + 3, b, b + 3, b + 2); } const b = (seg - 1) * 2; ix.push(b, b + 1, b + 2);
    const a = new Float32Array(count * 4), c = new Uint8Array(count * 4); let cx = 0, cy = 0; for (let i = 0; i < count; i++) { if (i % bunch === 0) { cx = rnd(); cy = rnd(); } const an = rnd() * 6.283, r = Math.sqrt(rnd()) * [.075, .13, .3][k]; a.set([(cx + Math.cos(an) * r / size + 1) % 1, (cy + Math.sin(an) * r / size + 1) % 1, an + (rnd() - .5) * 1.4, rnd()], i * 4); c.set([rnd() * 255, rnd() * 255, rnd() * 255, r / .3 * 255], i * 4); }
    // (shuffled by bunch already: drawing fewer thins it evenly)
    g.setAttribute('position', new T.BufferAttribute(new Float32Array(v), 3)); g.setIndex(ix); g.setAttribute('a', new T.InstancedBufferAttribute(a, 4)); g.setAttribute('b', new T.InstancedBufferAttribute(c, 4, true)); g.instanceCount = count;
    const inner = [0, 10, 27][k], m = mat(GROUND + /* glsl */`in vec4 a, b; uniform float uSize, uWide, uIn, uThin; out vec3 C;
      void main() { vec2 p = uEye.xy + mod(a.xy * uSize - uEye.xy + uSize * .5, uSize) - uSize * .5, q = p - uEye.xy; float r = length(q), t = position.y; vec3 P; vec4 cs = projectionMatrix * viewMatrix * vec4(p, uEye.z - 1.4, 1.); if (r > .8 && (cs.w < -.3 || abs(cs.x) > cs.w + .7)) { gl_Position = vec4(2., 2., 2., 1.); return; } // out of view: gone before it costs anything
       
        float d = textureLod(tGrass, gUv(p), 0.).r, keep = step(a.w, d * (1. - smoothstep(uSize * .36, uSize * .5, r) * (uIn > 20. ? 0. : 1.))) * (uIn > 0. ? smoothstep(uIn * .30, uIn * .5, r + (b.x - .5) * uIn * .12) : 1.) * step(max(abs(p.x), abs(p.y)), uS * .46);
        vec3 V = normalize(vec3(q, 0.) + 1e-4); if (keep < .02 || dot(vec3(q, gH(p) - uEye.z), vec3(-viewMatrix[0][2], -viewMatrix[1][2], -viewMatrix[2][2])) < -1.) { gl_Position = vec4(2., 2., 2., 1.); return; }
        float h = mix(.12, .40, b.x * b.x * .6 + b.y * .4) * (.55 + .6 * d) * keep * (uIn > 20. ? 1.35 : uIn > 0. ? 1.15 : 1.), gust = sin(p.x * .55 + p.y * .2 - uTime * 1.5) * .5 + sin(p.x * 1.7 - p.y * .9 - uTime * 2.6) * .25 + sin(uTime * 5. + b.z * 40.) * .1 + .35;
        vec2 lean = vec2(cos(a.z), sin(a.z)) * (.18 + .75 * b.w + .3 * b.z) + vec2(.95, .2) * gust * .28; float near = smoothstep(.55, .1, r); lean += normalize(q + 1e-4) * near * 1.6;
        float bend = t * t; P = vec3(p, gH(p) - .01) + vec3(lean * h * (t * .35 + bend * .65), h * (t - .32 * bend * dot(lean, lean) * .7) * (1. - near * .5));
        vec2 side = normalize(mix(vec2(-V.y, V.x), vec2(cos(a.z * 3.1), sin(a.z * 3.1)), .45)); float w = max(uWide * (.7 + .7 * b.y), r * .00085); P.xy += side * position.x * w * pow(max(1. - t, 0.), .7) * keep;
        vec3 l = gL(p); bool straw = b.z < .70; vec3 tip = (straw ? vec3(.42, .33, .16) : vec3(.12, .19, .05)) * (.6 + .65 * b.x), al = mix(tip * .22, tip, min(1., t * 1.35)); float open = mix(.35, 1.15, t);
        vec3 e = uSkyCol * uDay * l.x * uSky * open; vec3 F = uFirePos - P; float fd = length(F); vec3 v = normalize(P - uEye); float thru = .75 + 1.5 * pow(max(dot(v, F / fd), 0.), 3.); // light through a blade, seen against it
        e += FIRE * (l.y * .55 + 170. / (39.5 * (fd * fd + .3)) * .22) * uFire * open * thru + WAG * l.z * uWag * open;
        vec3 L = uLan.xyz - P; e += LAN * uLan.w / (39.5 * (dot(L, L) + .06)) * open * .62; vec4 fg = mist(P); C = mix(al * e, fg.rgb, fg.a); gl_Position = projectionMatrix * viewMatrix * vec4(P, 1.); }`,
      `in vec3 C; void main() { o = vec4(C, 1.); }`, { uSize: { value: size }, uWide: { value: wide }, uIn: { value: inner }, uThin: { value: 1 } }, { side: T.DoubleSide });
    const o = add(g, m, -4 + k); o.userData.full = count; blades.push(o); // (drawn first: what grass hides is then never worked out)
  });

  // the sky, behind all of it
  const tri = new T.BufferGeometry(); tri.setAttribute('position', new T.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
  add(tri, mat(`out vec3 D; uniform mat4 uUn; void main() { gl_Position = vec4(position.xy, 1., 1.); vec4 p = uUn * vec4(position.xy, 1., 1.); D = p.xyz / p.w - uEye; }`, `in vec3 D; void main() { vec3 d = normalize(D); vec3 c = pano(d, 0.); if (uMix > .01) { vec3 g = floor(d * 190.); float s = fract(sin(dot(g, vec3(12.99, 78.23, 37.7))) * 43758.5); c += vec3(.8, .9, 1.) * smoothstep(.9985, 1., s) * smoothstep(.1, .5, d.z) * .10 * uMix * (.7 + .3 * sin(uTime * 2. + s * 900.)); } o = vec4(c, 1.); }`, { uUn: { value: new T.Matrix4() } }, { depthWrite: false, depthFunc: T.LessEqualDepth }), 5);
  const sky = scene.children.at(-1);

  // the flame, its sparks and its smoke
  const quad = new T.PlaneGeometry(1, 1), glow = { transparent: true, depthWrite: false, blending: T.CustomBlending, blendSrc: T.OneFactor, blendDst: T.OneFactor, side: T.DoubleSide };
  const fz = height(FP[0], FP[1]) + .08, FT = A.tex.flame;
  add(quad, mat(/* glsl */`out vec2 q; uniform vec3 uAt; uniform vec2 uWH; void main() { q = uv; float s = .35 + .75 * uLevel; vec2 r = normalize(vec2(uAt.y - uEye.y, uEye.x - uAt.x)); vec3 p = uAt + vec3(-r * position.x * uWH.x * (.6 + .45 * uLevel), (position.y + .5) * uWH.y * s - .055); gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.); }`, /* glsl */`
    in vec2 q; uniform sampler2D tF; uniform float uTop; vec3 cell(float k) { float i = mod(k, 8.), j = floor(mod(k, 64.) / 8.); vec2 u = vec2(clamp(q.x, .01, .99), clamp(1. - q.y, .01, .99)); vec3 c = textureLod(tF, (vec2(i, j) + u) / 8., 0.).rgb; return c * c * uTop; }
    void main() { float f = uTime * 13.; vec3 c = mix(cell(floor(f)), cell(floor(f) + 1.), fract(f)); float b = max(c.r, .0001); c = vec3(b, b * mix(.13, .46, smoothstep(.5, 11., b)), b * mix(.002, .05, smoothstep(3., 14., b))); o = vec4(c * smoothstep(.0, .12, uLevel) * 1.7, 0.); }`,
    { uAt: { value: new T.Vector3(FP[0], FP[1], fz) }, uWH: { value: new T.Vector2(FT.wide, FT.tall) }, tF: { value: flame }, uTop: { value: FT.top } }, glow), 10);
  const cloud = (count, vert, frag, uniforms, o, order) => { const g = new T.InstancedBufferGeometry(); g.setAttribute('position', quad.attributes.position); g.setAttribute('uv', quad.attributes.uv); g.setIndex(quad.index); const s = new Float32Array(count * 4); for (let i = 0; i < s.length; i++) s[i] = rnd(); g.setAttribute('s', new T.InstancedBufferAttribute(s, 4)); g.instanceCount = count; return add(g, mat('in vec4 s; out vec2 q; out float k; vec3 face(vec3 c, vec2 e) { return c + vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]) * e.x + vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]) * e.y; }\n' + vert, 'in vec2 q; in float k;\n' + frag, uniforms, o), order); };
  const at = { uAt: { value: new T.Vector3(FP[0], FP[1], fz) } };
  cloud(90, /* glsl */`uniform vec3 uAt; void main() { float since = uTime - uFeed, burst = step(.55, s.w) * smoothstep(2.2, .2, since) * step(0., since), life = mix(.8, 2.2, s.x), u = burst > 0. ? clamp(since / life - s.y * .25, 0., 1.) : fract(uTime / life + s.y * 7.); float on = burst > 0. ? 1. : step(s.z, uLevel * .5);
      float h = (burst > 0. ? 2.9 : 2.0) * mix(.4, 1., s.z) * (1. - pow(1. - u, 1.7)); vec3 p = uAt + vec3((s.x - .5) * .22 + sin(u * 5. + s.y * 40.) * .2 * u + h * u * .3, (s.w - .5) * .22 + cos(u * 4. + s.z * 40.) * .2 * u + h * u * .1, .12 + h);
      k = on * sin(3.14 * min(1., u * 1.02)) * (.6 + .4 * sin(uTime * 30. + s.x * 99.)); q = uv; float w = max(.0045, distance(p, uEye) * .0011); gl_Position = projectionMatrix * viewMatrix * vec4(face(p, position.xy * w), 1.); }`,
    `void main() { float r = length(q - .5) * 2.; o = vec4(vec3(1., .36, .05) * smoothstep(1., .1, r) * k * 22., 0.); }`, at, glow, 11);
  cloud(16, /* glsl */`uniform vec3 uAt; void main() { float u = fract(uTime * .11 + s.x), h = u * 3.4; vec3 p = uAt + vec3((s.y - .5) * .2 + h * .34 + sin(u * 6. + s.z * 9.) * .16, (s.z - .5) * .2 + h * .12, .5 + h); k = sin(3.14 * u) * (.3 + .7 * uLevel); float w = .35 + u * 1.5, a = s.w * 6.28 + u * 1.5; q = uv; vec2 e = mat2(cos(a), sin(a), -sin(a), cos(a)) * position.xy; gl_Position = projectionMatrix * viewMatrix * vec4(face(p, e * w), 1.); q.x += floor(s.w * 7.); }`,
    /* glsl */`float n2(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); vec4 h = fract(sin(vec4(dot(i, vec2(12.9, 78.2)), dot(i + vec2(1, 0), vec2(12.9, 78.2)), dot(i + vec2(0, 1), vec2(12.9, 78.2)), dot(i + 1., vec2(12.9, 78.2)))) * 43758.); return mix(mix(h.x, h.y, f.x), mix(h.z, h.w, f.x), f.y); }
    void main() { vec2 c = fract(q) - .5; float r = length(c) * 2., n = n2(q * 5.) * .6 + n2(q * 11.) * .4, a = smoothstep(1., .2, r + n * .5 - .1) * k * .10; o = vec4((vec3(.5, .52, .6) * uSky * .12 + FIRE * uFire * .05) * a, a); }`, at, { transparent: true, depthWrite: false, blending: T.CustomBlending, blendSrc: T.OneFactor, blendDst: T.OneMinusSrcAlphaFactor, side: T.DoubleSide }, 9);

  // loose things: sticks lie in the grass, and one lantern hangs from a staff in the hand
  const loose = (g, tex, extra, frag, o) => { const u = { ...g.userData, uM: { value: new T.Matrix4() }, uL: { value: new T.Vector3(.2, 0, 0) }, tC: { value: tex }, uMark: { value: 0 }, ...extra }; const m = add(g, mat(/* glsl */`uniform vec3 uLo, uSize; uniform mat4 uM; out vec3 P, G, Q; out vec2 uvv; void main() { Q = uLo + position.xyz * uSize; vec4 p = uM * vec4(Q, 1.); P = p.xyz; G = mat3(uM) * normal; uvv = vec2(uv.x, 1. - uv.y); gl_Position = projectionMatrix * viewMatrix * p; }`, 'uniform sampler2D tC, tN; uniform vec3 uL; uniform float uMark; in vec3 P, G, Q; in vec2 uvv;\n' + frag, u, { side: T.DoubleSide, ...o })); m.at = u.uM.value; m.light = u.uL.value; m.mark = u.uMark; return m; };
  const lightAt = (() => { const d = gLight.image.data, w = gLight.image.width, t = A.tex.ground_light.tops; return (x, y) => { const i = Math.max(0, Math.min(w - 1, (x / S + .5) * w | 0)), j = Math.max(0, Math.min(w - 1, (.5 - y / S) * w | 0)), k = (j * w + i) * 4; return [0, 1, 2].map(c => (d[k + c] / 255) ** 3 * t[c]); }; })();
  const stickG = [0, 1, 2].map(i => shape('stick' + i));
  const stick = (i, x, y, turn = 0) => { const s = loose(stickG[i % 3], stickColor, {}, `void main() { vec3 n = normalize(G); if (!gl_FrontFacing) n = -n; vec3 a = texture(tC, uvv).rgb; vec3 c = lit(P, n, n, a, .8, 0., uL, .25); float r = clamp(1. - abs(dot(n, normalize(uEye - P))), 0., 1.); r *= r; c += vec3(1., .62, .3) * r * uMark * .22; o = vec4(air(c, P), 1.); }`, {}); s.place = (x, y, z = height(x, y) + .02, turn = 0, tilt = 0, size = 1) => { const e = 1.2, sx = (height(x + e / 2, y) - height(x - e / 2, y)) / e, sy = (height(x, y + e / 2) - height(x, y - e / 2)) / e; s.at.makeRotationZ(turn).premultiply(new T.Matrix4().makeRotationFromQuaternion(new T.Quaternion().setFromUnitVectors(new T.Vector3(0, 0, 1), new T.Vector3(-sx, -sy, 1).normalize()))).multiply(new T.Matrix4().makeRotationX(tilt)).scale(new T.Vector3(size, size, size)).setPosition(x, y, z); s.light.set(...lightAt(x, y)); s.position2 = [x, y]; }; s.place(x, y, undefined, turn); return s; };
  const lantern = loose(shape('lantern'), lanColor, { tN: { value: lanSurf } }, `void main() { vec3 n = normalize(G); if (!gl_FrontFacing) n = -n; vec3 a = texture(tC, uvv).rgb, s = texture(tN, uvv).rgb; vec3 c = lit(P, n, n, a, max(.3, s.r), s.g, uL, .3) * mix(1., .075, clamp(uLan.w * .2, 0., 1.)); c += a * LAN * uLan.w * .022 * smoothstep(.13, .03, abs(Q.z - .13)); o = vec4(c, 1.); }`);
  const staffG = new T.TubeGeometry(new T.CatmullRomCurve3([[0, 0, -1.3], [.01, .012, -.7], [-.012, 0, -.2], [0, 0, .1], [-.02, 0, .17], [-.075, 0, .20], [-.115, 0, .175]].map(p => new T.Vector3(...p))), 60, .0105, 10), staffU = { uM: { value: new T.Matrix4() }, uL: { value: new T.Vector3(.2, 0, 0) } };
  const staff = add(staffG, mat(`uniform mat4 uM; out vec3 P, G, Q; void main() { Q = position; vec4 p = uM * vec4(position, 1.); P = p.xyz; G = mat3(uM) * normal; gl_Position = projectionMatrix * viewMatrix * p; }`, `uniform vec3 uL; in vec3 P, G, Q; float h(vec2 p) { return fract(sin(dot(p, vec2(12.9, 78.2))) * 43758.); } float n2(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + 1.), f.x), f.y); }
    void main() { vec3 n = normalize(G); float a = atan(Q.y, Q.x), g = n2(vec2(a * 9., Q.z * 14.)) * .6 + n2(vec2(a * 26., Q.z * 40.)) * .4; float ring = smoothstep(.012, .0, abs(fract(Q.z * 3.1 + .2 * sin(a)) - .5)) * .7; vec3 c = mix(vec3(.030, .017, .010), vec3(.125, .078, .045), g) * (1. - ring); vec3 t = normalize(vec3(-n.y, n.x, 0.)); n = normalize(n + t * (n2(vec2(a * 9. + .4, Q.z * 14.)) - g) * 1.4); o = vec4(lit(P, n, n, c, .85, 0., uL, .2) * mix(1., .13, clamp(uLan.w * .2, 0., 1.)), 1.); }`, staffU));
  staff.at = staffU.uM.value; staff.light = staffU.uL.value;
  const flameAt = { uAt: { value: new T.Vector3() } }; // the lantern's own little flame
  cloud(1, `uniform vec3 uAt; void main() { k = uLan.w; q = uv; gl_Position = projectionMatrix * viewMatrix * vec4(face(uAt, position.xy * vec2(.34, .34)), 1.); }`, `void main() { vec2 c = (q - vec2(.5, .5)) * vec2(15., 7.5); c.x *= 1. + max(0., c.y) * 1.6; float r = length(c); o = vec4((vec3(1., .50, .10) * smoothstep(.55, .05, r) * .30 + vec3(1., .40, .09) * (max(0., exp(-dot(q - .5, q - .5) * 90.) - .01) * .10 + max(0., exp(-dot(q - .5, q - .5) * 20.) - .02) * .022)) * min(k, 16.) * .6, 0.); }`, flameAt, { ...glow, depthTest: false }, 12);

  // eyes in the dark: { p: [x, y, z], open: 0..1, size, seen: 0..1 }
  const eyes = [], eyeG = new T.InstancedBufferGeometry(), eyeP = new T.InstancedBufferAttribute(new Float32Array(16 * 4), 4), eyeB = new T.InstancedBufferAttribute(new Float32Array(16 * 4), 4); eyeP.setUsage(T.DynamicDrawUsage); eyeB.setUsage(T.DynamicDrawUsage);
  eyeG.setAttribute('position', quad.attributes.position); eyeG.setAttribute('uv', quad.attributes.uv); eyeG.setIndex(quad.index); eyeG.setAttribute('e', eyeP); eyeG.setAttribute('f', eyeB); eyeG.instanceCount = 0;
  add(eyeG, mat(/* glsl */`in vec4 e, f; out vec2 q; out vec4 K; void main() { q = position.xy; K = f; vec2 r = normalize(vec2(uEye.y - e.y, e.x - uEye.x)); vec3 p = e.xyz + vec3(r * position.x * 1.9 * e.w, (position.y * 1.5 - .12) * e.w); gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.); }`, /* glsl */`
    in vec2 q; in vec4 K; float h(vec2 p) { return fract(sin(dot(p, vec2(12.9, 78.2))) * 43758.); } float n2(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + 1.), f.x), f.y); }
    void main() { vec2 p = q * vec2(1.9, 1.5) + vec2(0., -.12); float fur = (n2(p * 9. + K.w * 9. + vec2(0., uTime * .25)) * .6 + n2(p * 23. - K.w * 5.) * .4) * .17; // a head, low shoulders, no clear edge
      float head = length((p - vec2(0., .02)) * vec2(1.05, 1.25)) - .20, ear = min(length((p - vec2(-.15, .22)) * vec2(1.6, .8)), length((p - vec2(.15, .22)) * vec2(1.6, .8))) - .09, body = length((p - vec2(.05, -.38)) * vec2(.62, 1.)) - .32, a = smoothstep(.07, -.10, min(min(head, ear), body) + fur) * K.z * .93;
      vec2 s = vec2(abs(p.x) - .072, p.y - .045 - .015 * sin(K.w * 5.)); s.y += s.x * .22; float lid = max(.02, K.x), r = length(s * vec2(1., 1. / lid)) / .034, pup = smoothstep(.16, .30, length(s * vec2(2.6, .8)) / .034); vec3 g = mix(vec3(1., .62, .16), vec3(.75, 1., .55), fract(K.w * 3.7)) * smoothstep(1.05, .75, r) * mix(.10, 1., pup) * K.y * step(.05, K.x) + vec3(1., .6, .2) * exp(-r * r * .10) * K.y * .035 * K.x; o = vec4(g * 5., a); }`, {}, { transparent: true, depthWrite: false, blending: T.CustomBlending, blendSrc: T.OneFactor, blendDst: T.OneMinusSrcAlphaFactor, side: T.DoubleSide }), 8);

  // ---- the lens: glow, film curve, grain
  const fs = (frag, uniforms) => { const s = new T.Scene(), m = new T.Mesh(tri, new T.ShaderMaterial({ glslVersion: T.GLSL3, vertexShader: 'out vec2 u; void main() { u = position.xy * .5 + .5; gl_Position = vec4(position.xy, 0., 1.); }', fragmentShader: 'precision highp float; in vec2 u; out vec4 o;\n' + frag, uniforms, depthTest: false, depthWrite: false })); m.frustumCulled = false; s.add(m); return { s, m: m.material, u: m.material.uniforms }; };
  const half = { type: T.HalfFloatType, format: T.RGBAFormat, depthBuffer: false, minFilter: T.LinearFilter, magFilter: T.LinearFilter }, main = new T.WebGLRenderTarget(4, 4, { ...half, depthBuffer: true, samples: Q.msaa }), chain = Array.from({ length: Q.steps }, () => [new T.WebGLRenderTarget(4, 4, half), new T.WebGLRenderTarget(4, 4, half)]);
  const down = fs(/* glsl */`uniform sampler2D t; uniform vec2 px; uniform float first; vec3 g(vec2 d) { vec3 c = texture(t, u + d * px).rgb; if (first > .5 && (any(isnan(c)) || any(isinf(c)))) return vec3(0.); c = clamp(c, 0., 40.); if (first > .5) { float b = max(c.r, max(c.g, c.b)); c *= smoothstep(.55, 1.6, b) / (1. + b * .02); } return c; } void main() { o = vec4(g(vec2(0.)) * .25 + (g(vec2(1.5, .5)) + g(vec2(-.5, 1.5)) + g(vec2(-1.5, -.5)) + g(vec2(.5, -1.5))) * .1875, 1.); }`, { t: { value: null }, px: { value: new T.Vector2() }, first: { value: 0 } });
  const up = fs(`uniform sampler2D t, b; uniform vec2 px; void main() { vec3 c = vec3(0.); for (int i = 0; i < 9; i++) { vec2 d = vec2(i % 3 - 1, i / 3 - 1); c += texture(t, u + d * px).rgb * (2. - abs(d.x)) * (2. - abs(d.y)); } o = vec4(texture(b, u).rgb + c / 16. * .82, 1.); }`, { t: { value: null }, b: { value: null }, px: { value: new T.Vector2() } });
  const last = fs(/* glsl */`uniform sampler2D t, b; uniform float ex, time, black, hurt; uniform vec2 size;
    vec3 agx(vec3 c) { const mat3 a = mat3(.6274, .0691, .0164, .3293, .9195, .0880, .0433, .0113, .8956), z = mat3(1.6605, -.1246, -.0182, -.5876, 1.1329, -.1006, -.0728, -.0083, 1.1187), i = mat3(.856627153, .137318973, .111898213, .095121241, .761241991, .076799419, .048251606, .101439036, .811302368), f = mat3(1.12710058, -.14132976, -.14132976, -.1106066431, 1.157823702, -.1106066431, -.0164939387, -.0164939387, 1.251936407);
      c = i * (a * max(c, 0.)); c = clamp((log2(max(c, 1e-10)) + 12.47393) / 16.5, 0., 1.); vec3 x2 = c * c, x4 = x2 * x2; c = 15.5 * x4 * x2 - 40.14 * x4 * c + 31.96 * x4 - 6.868 * x2 * c + .4298 * x2 + .1191 * c - .00232; c = f * c; c = pow(max(c, 0.), vec3(2.2)); return clamp(z * c, 0., 1.); }
    void main() { vec2 p = u - .5; vec3 c = texture(t, u).rgb; if (any(isnan(c)) || any(isinf(c))) c = vec3(0.); c = max(c, 0.) + texture(b, u).rgb * .055; c *= ex * (1. - dot(p, p) * .55); c = agx(c); float g = fract(sin(dot(gl_FragCoord.xy + fract(time) * 91., vec2(12.9898, 78.233))) * 43758.5); c = mix(c * 12.92, 1.055 * pow(c, vec3(1. / 2.4)) - .055, step(.0031308, c)); c += (g - .5) * .028; c = mix(c, vec3(.25, .02, .0), hurt * dot(p, p) * 1.6); o = vec4(c * (1. - black), 1.); }`,
    { t: { value: null }, b: { value: null }, ex: { value: 2 ** A.place.EXPOSURE }, time: { value: 0 }, black: { value: 0 }, hurt: { value: 0 }, size: { value: new T.Vector2() } });
  const pass = (p, to) => { gl.setRenderTarget(to); gl.render(p.s, camera); };

  // Paints a picture (a canvas: white is paint) on the set's cloth, seen from one side. at: the middle; turn: degrees; half: metres each way; lo, hi: heights.
  const setU = scene.children[0].material.uniforms, paint = (c, { at, turn, half, lo, hi, amount = .9 }) => { const t = new T.CanvasTexture(c); t.flipY = false; t.colorSpace = T.NoColorSpace; t.generateMipmaps = true; t.minFilter = T.LinearMipmapLinearFilter; t.anisotropy = Q.aniso; setU.tP.value = t; const a = turn * Math.PI / 180; setU.uP.value.set(at[0], at[1], Math.cos(a), Math.sin(a)); setU.uP2.value.set(half, lo, hi, amount); };
  const W = { paint, T, gl, scene, camera, U, A, Q, height, lightAt, stick, lantern, staff, eyes, eyeMax: 16, blades, last: last.u, scale: 1, S, fire: { x: FP[0], y: FP[1] }, flameAt: flameAt.uAt.value, stats: { tris: 0, calls: 0 } };
  // The canvas keeps its size while the game runs: changing it wipes what was just drawn, which is a black flash (the user saw
  // four). When the frame rate needs help, W.scale shrinks the picture behind it, and only just before the next one is drawn.
  let w = 0, h = 0, stale = true; W.resize = () => { stale = true; };
  const refit = () => {
    stale = false; const cw = canvas.clientWidth || innerWidth, ch = canvas.clientHeight || innerHeight, r = Math.min(devicePixelRatio || 1, Q.ratio), fw = Math.max(2, Math.round(cw * r)), fh = Math.max(2, Math.round(ch * r)); if (canvas.width !== fw || canvas.height !== fh) { gl.setPixelRatio(1); gl.setSize(fw, fh, false); }
    const nw = Math.max(2, Math.round(fw * W.scale)), nh = Math.max(2, Math.round(fh * W.scale)); if (nw !== w || nh !== h) { w = nw; h = nh; main.setSize(w, h); chain.forEach(([a, b], i) => { const x = Math.max(2, w >> (i + 1)), y = Math.max(2, h >> (i + 1)); a.setSize(x, y); b.setSize(x, y); }); }
    camera.aspect = cw / ch; camera.fov = camera.aspect > 1 ? 58 : 74; camera.updateProjectionMatrix();
  };
  // The eye: where, which way (turn 0 is north, up is positive).
  W.look = (x, y, z, turn, tilt, roll = 0) => { camera.position.set(x, y, z); camera.rotation.order = 'ZXY'; camera.rotation.set(Math.PI / 2 + tilt, 0, -turn, 'ZXY'); if (roll) camera.rotateZ(roll); camera.updateMatrixWorld(); };
  W.grass = share => blades.forEach(b => { b.geometry.instanceCount = Math.round(b.userData.full * share); });
  W.render = dt => {
    if (stale) refit();
    U.uTime.value += dt; U.uEye.value.copy(camera.position); sky.material.uniforms.uUn.value.copy(camera.matrixWorld).multiply(camera.projectionMatrixInverse);
    const k = Math.min(16, eyes.length); eyeG.instanceCount = k; const order = eyes.map(e => [e, (e.p[0] - camera.position.x) ** 2 + (e.p[1] - camera.position.y) ** 2]).sort((a, b) => b[1] - a[1]); for (let i = 0; i < k; i++) { const e = order[i][0]; eyeP.setXYZW(i, ...e.p, e.size); eyeB.setXYZW(i, e.open, e.shine, e.seen, e.seed); } eyeP.needsUpdate = eyeB.needsUpdate = true;
    gl.info.autoReset = false; gl.info.reset(); gl.setRenderTarget(main); gl.clear(true, true, false); gl.render(scene, camera); W.stats.tris = gl.info.render.triangles; W.stats.calls = gl.info.render.calls;
    let src = main; chain.forEach(([a], i) => { down.u.t.value = src.texture; down.u.px.value.set(1 / src.width, 1 / src.height); down.u.first.value = i ? 0 : 1; pass(down, a); src = a; });
    for (let i = chain.length - 2; i >= 0; i--) { up.u.t.value = src.texture; up.u.b.value = chain[i][0].texture; up.u.px.value.set(1 / src.width, 1 / src.height); pass(up, chain[i][1]); src = chain[i][1]; }
    last.u.t.value = main.texture; last.u.b.value = src.texture; last.u.time.value = U.uTime.value % 10; pass(last, null);
  };
  // Holds the frame rate: fewer pixels first, then thinner grass; gives them back slowly.
  let slow = 0, good = 0, share = 1; W.pace = ms => { if (ms > 100) return; if (ms > 21) { slow += ms; good = 0; } else { good += ms; slow = Math.max(0, slow - ms * .5); } if (slow > 900) { slow = 0; if (W.scale > .62) { W.scale = Math.max(.6, W.scale - .1); W.resize(); } else if (share > .4) W.grass(share = Math.max(.35, share - .15)); } if (good > 9000 && ms < 13) { good = 0; if (share < 1) W.grass(share = Math.min(1, share + .15)); else if (W.scale < 1) { W.scale = Math.min(1, W.scale + .1); W.resize(); } } };
  refit(); addEventListener('resize', W.resize); return W;
}
