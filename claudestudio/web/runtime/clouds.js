// Clouds (classes/Clouds.yaml; create.roblox.com/docs/environment/clouds): a layer of cloud over the place, drawn only
// while a Clouds sits under the Workspace's Terrain with Enabled (the first such one). Our own look, not Roblox's
// (CLAUDE.md): fractal noise on a flat layer far overhead, seen through a dome that follows the camera.
// - Cover (0 to 1): how much of the layer is cloud (the noise above 1 - Cover);
// - Density (0 to 1): light and see-through when low, heavy and dark-bellied when high;
// - Color: the clouds' own colour, lit by the sky around them (its cube, which already follows the time of day, the
//   sunset and an Atmosphere), brighter toward the sun;
// - GlobalWind (Workspace) carries them along ("customize their direction and speed through global wind"); without
//   wind they still change slowly.
// OURS: the layer's height (1200 studs), the noise, the lighting, the wind's scale; they cast no shadows.
import { Effect } from '@babylonjs/core/Materials/effect.js';
import { ShaderMaterial } from '@babylonjs/core/Materials/shaderMaterial.js';
import { CreateSphere } from '@babylonjs/core/Meshes/Builders/sphereBuilder.js';
import { Mesh } from '@babylonjs/core/Meshes/mesh.js';
import { Color3, Vector2, Vector3 } from '@babylonjs/core/Maths/math.js';

export const LAYER_HEIGHT = 1200, WIND_SCALE = 3, DOME = 3800;

Effect.ShadersStore.studioCloudsVertexShader = `
precision highp float;
attribute vec3 position;
uniform mat4 world;
uniform mat4 viewProjection;
varying vec3 vDir;
void main(void) { vDir = position; gl_Position = viewProjection * world * vec4(position, 1.0); }`;
Effect.ShadersStore.studioCloudsFragmentShader = `
precision highp float;
varying vec3 vDir;
uniform vec3 camPos;
uniform vec2 drift;
uniform float cover, density, height;
uniform vec3 tint, sunDir;
uniform samplerCube sky;
float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p), u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y);
}
float fbm(vec2 p) {
  float s = 0.0, a = 0.5;
  for (int k = 0; k < 6; k++) { s += a * noise(p); p = mat2(1.6, 1.2, -1.2, 1.6) * p + vec2(3.1, 1.7); a *= 0.5; }
  return s;
}
void main(void) {
  vec3 d = normalize(vDir);
  if (abs(d.y) < 0.004) discard;
  float t = (height - camPos.y) / d.y;
  if (t <= 0.0) discard;
  vec2 at = camPos.xz + d.xz * t + drift;
  float n = fbm(at / 700.0);
  float edge = 1.0 - cover;
  float c = cover <= 0.0 ? 0.0 : smoothstep(edge - 0.06, edge + 0.16, n);
  float thick = smoothstep(edge, edge + 0.35, n);
  float far = 1.0 - smoothstep(6000.0, 16000.0, t); // (thinning toward the horizon)
  float a = c * mix(0.25, 1.0, density) * far;
  if (a < 0.003) discard;
  vec3 around = textureCube(sky, normalize(mix(d, vec3(0.0, 1.0, 0.0), 0.4)), 5.0).rgb;
  vec3 toSun = textureCube(sky, sunDir, 4.0).rgb;
  float glow = pow(max(dot(d, sunDir), 0.0), 6.0) * (1.0 - thick);
  float shade = 1.0 - 0.6 * density * thick;
  vec3 lit = tint * (around * 1.35 * shade + toSun * glow * 0.5);
  gl_FragColor = vec4(lit, a);
}`;

export class CloudLayer {
  constructor(dm, scene, sky) {
    Object.assign(this, { dm, scene, sky, drift: new Vector2(0, 0), shown: null });
    const m = this.mesh = CreateSphere('studio/clouds', { diameter: DOME, segments: 24, sideOrientation: Mesh.BACKSIDE }, scene);
    m.isPickable = false; m.infiniteDistance = true; m.alwaysSelectAsActiveMesh = true; m.applyFog = false;
    const mat = this.mat = new ShaderMaterial('studio/clouds', scene, 'studioClouds', {
      attributes: ['position'], uniforms: ['world', 'viewProjection', 'camPos', 'drift', 'cover', 'density', 'height', 'tint', 'sunDir'], samplers: ['sky'], needAlphaBlending: true,
    });
    mat.backFaceCulling = false; mat.disableDepthWrite = true; mat.alphaMode = 2; // (ALPHA_COMBINE)
    m.material = mat;
    m.setEnabled(false);
  }
  /** The Clouds drawn now: the first under the Terrain with Enabled, or null. */
  active() {
    const T = this.dm.workspace && this.dm.workspace.children.find(c => c.ClassName === 'Terrain');
    return (T && T.children.find(c => c.ClassName === 'Clouds' && c.props.Enabled !== false)) || null;
  }
  update(dt = 0) {
    const c = this.active();
    this.mesh.setEnabled(!!c);
    this.shown = c;
    if (!c) return;
    const P = c.props, W = this.dm.workspace.props.GlobalWind, cam = this.scene.activeCamera;
    this.drift.x -= ((W ? W.x : 0) * WIND_SCALE + 0.6) * dt; // (the noise moves the other way to the layer: carried with the wind)
    this.drift.y -= (W ? W.z : 0) * WIND_SCALE * dt;
    const lin = v => Math.pow(Math.max(0, v), 2.2), col = P.Color || { r: 1, g: 1, b: 1 };
    const sun = this.scene.lights.find(l => l.name === 'sun');
    const sd = sun ? sun.direction.scale(-1).normalize() : new Vector3(0, 1, 0);
    const m = this.mat;
    m.setVector3('camPos', cam ? cam.globalPosition : Vector3.Zero());
    m.setVector2('drift', this.drift);
    m.setFloat('cover', Math.min(1, Math.max(0, +P.Cover || 0)));
    m.setFloat('density', Math.min(1, Math.max(0, +P.Density || 0)));
    m.setFloat('height', LAYER_HEIGHT);
    m.setColor3('tint', new Color3(lin(col.r), lin(col.g), lin(col.b)));
    m.setVector3('sunDir', sd);
    m.setTexture('sky', this.sky.env);
  }
}
