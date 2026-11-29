// Explosions seen (Explosion in web/datamodel.js does the rest). A Visible one bursts where it went off, the same size
// whatever its BlastRadius ("The size of the Explosion's visual effect is the same regardless of BlastRadius"), at its
// TimeScale ("controls the speed of the particle effect"). OURS, the look (Roblox's isn't described):
// - a flash: one soft white-hot glow swelling to about 4.5 studs in 0.08 s, cooling to orange and gone by 0.3 s, and a
//   light flashing out over 0.6 s;
// - fire: puffs thrown out of a 2-stud ball at mixed speeds that brake hard into a ~6-stud fireball, yellow-white to orange to
//   dull red, additive, over 0.45 to 0.8 s;
// - smoke: grey puffs that drift up and spread to 8 studs, lit by the scene, gone after about 2.5 s;
// - sparks: streaks flung out fast, falling under gravity, bouncing off parts where the tier allows rays.
// The particles are the ParticleEmitter runtime's (runtime/particles.js own): one set of emitters per TimeScale,
// shared by every explosion, their host moved to each one as it bursts (the particles live in the world, so moving
// it doesn't move the earlier ones; the flash comes from the explosion's point). LocalTransparencyModifier: not applied
// (OURS: it's for the local player's own view).
import { PointLight } from '@babylonjs/core/Lights/pointLight.js';
import { Light } from '@babylonjs/core/Lights/light.js';
import { Vector3, Color3 } from '@babylonjs/core/Maths/math.js';
import { NumberRange, NumberSequence, ColorSequence, C3, V3, V2 } from '../datamodel.js';
import { CF } from '../cframe.js';

const LIGHT_LIFE = 0.6;
const ns = k => new NumberSequence(k), cs = k => new ColorSequence(k.map(([t, r, g, b]) => [t, new C3(r, g, b)]));
// Each kind: how many per explosion, and the emitter's properties.
const KINDS = {
  flash: [1, {
    Texture: 'studio://textures/particles/glow', Speed: new NumberRange(0, 0), Lifetime: new NumberRange(0.3, 0.3), point: true,
    Size: ns([[0, 1.5, 0], [0.27, 4.5, 0], [1, 3, 0]]), Transparency: ns([[0, 0, 0], [0.4, 0.1, 0], [1, 1, 0]]),
    Color: cs([[0, 1, 1, 0.92], [0.5, 1, 0.8, 0.45], [1, 1, 0.5, 0.2]]), LightEmission: 1, Brightness: 4, LightInfluence: 0,
  }],
  fire: [50, {
    Texture: 'rbxasset://textures/particles/smoke_main.dds', Shape: 'Sphere', ShapeStyle: 'Volume', Speed: new NumberRange(2, 16), Drag: 0.12,
    Lifetime: new NumberRange(0.45, 0.8), Rotation: new NumberRange(0, 360), RotSpeed: new NumberRange(-90, 90),
    Size: ns([[0, 2.4, 0.6], [0.3, 4.6, 0.8], [1, 3.6, 0.6]]), Transparency: ns([[0, 0, 0], [0.5, 0.25, 0], [1, 1, 0]]),
    Color: cs([[0, 1, 1, 0.85], [0.2, 1, 0.72, 0.25], [0.6, 1, 0.33, 0.07], [1, 0.3, 0.07, 0.02]]), LightEmission: 0.85, Brightness: 3, LightInfluence: 0,
  }],
  smoke: [32, {
    Texture: 'rbxasset://textures/particles/smoke_main.dds', Shape: 'Sphere', ShapeStyle: 'Volume', Speed: new NumberRange(2, 9), Drag: 0.35,
    Acceleration: new V3(0, 3, 0), Lifetime: new NumberRange(1.6, 2.6), Rotation: new NumberRange(0, 360), RotSpeed: new NumberRange(-30, 30),
    Size: ns([[0, 3, 0.5], [0.4, 7, 1], [1, 9, 1]]), Transparency: ns([[0, 1, 0], [0.1, 0.3, 0], [0.6, 0.55, 0], [1, 1, 0]]),
    Color: cs([[0, 0.24, 0.22, 0.21], [1, 0.45, 0.43, 0.42]]), LightEmission: 0, Brightness: 1, LightInfluence: 1,
  }],
  sparks: [30, {
    Texture: 'rbxasset://textures/particles/sparkles_main.dds', Shape: 'Sphere', ShapeStyle: 'Volume', Speed: new NumberRange(25, 55), Drag: 0.45,
    Acceleration: new V3(0, -50, 0), Lifetime: new NumberRange(0.4, 1), Orientation: 'VelocityParallel',
    Size: ns([[0, 0.35, 0], [0.6, 0.25, 0], [1, 0, 0]]), Squash: ns([[0, 2.5, 0], [1, 1.5, 0]]), Transparency: ns([[0, 0, 0], [1, 0.3, 0]]),
    Color: cs([[0, 1, 0.88, 0.55], [1, 1, 0.45, 0.1]]), LightEmission: 1, Brightness: 4, LightInfluence: 0, Collision: 'Bounce', Bounciness: 0.35,
  }],
};

export class ExplosionDrawing {
  constructor(scene, dm, { particles = null, localLights = null } = {}) {
    Object.assign(this, { scene, dm, particles, localLights });
    this.live = []; // { e, light, entry, t }
    this.sets = new Map(); // TimeScale -> { host, point, emitters: { kind: ParticleEmitter } }
    dm.hooks.explosion = e => { if (e.props.Visible) this.add(e); };
  }
  // The shared emitters for one TimeScale: on a 2-stud host, the flash on a point.
  set(ts) {
    const key = Math.round(Math.max(0, Math.min(1, ts)) * 100) / 100;
    if (!this.sets.has(key)) {
      const make = size => { const h = this.dm.create('Part'); h.props.Size = new V3(size, size, size); h.props.Anchored = true; return h; };
      const host = make(2), point = make(0.01), emitters = {};
      for (const [kind, [, { point: atPoint, ...props }]] of Object.entries(KINDS)) {
        const pe = this.dm.create('ParticleEmitter'), h = atPoint ? point : host;
        Object.assign(pe.props, props, { Enabled: false, Rate: 0, TimeScale: key, SpreadAngle: new V2(0, 0) });
        pe.parent = h; h.children.push(pe);
        this.particles.own(pe);
        emitters[kind] = pe;
      }
      this.sets.set(key, { host, point, emitters });
    }
    return this.sets.get(key);
  }
  add(e) {
    const P = e.props, at = P.Position;
    if (this.particles) {
      const { host, point, emitters } = this.set(P.TimeScale);
      host.props.CFrame = point.props.CFrame = new CF([at.x, at.y, at.z, 1, 0, 0, 0, 1, 0, 0, 0, 1]);
      for (const [kind, [n]] of Object.entries(KINDS)) this.particles.burst(emitters[kind], n);
    }
    const light = new PointLight('Explosion', new Vector3(at.x, at.y, at.z), this.scene);
    light.diffuse = new Color3(1, 0.62, 0.3); light.specular = Color3.Black(); light.range = 40; light.intensity = 0; light.falloffType = Light.FALLOFF_STANDARD;
    let entry = null;
    if (this.localLights) { light.setEnabled(false); entry = this.localLights.addExternal(light); } // LocalLights turns it on where it reaches
    this.live.push({ e, light, entry, t: 0 });
  }
  update(dt) {
    // A set whose particles are all gone is let go (an emitter, even empty, keeps the soft-particle depth pass on).
    for (const [key, { host, point, emitters }] of this.sets) {
      if (Object.values(emitters).some(pe => this.particles.alive(pe) > 0)) continue;
      for (const pe of Object.values(emitters)) this.particles.disown(pe);
      host.children.length = 0; point.children.length = 0; this.sets.delete(key);
    }
    for (const x of this.live.slice()) {
      x.t += dt * Math.max(0, Math.min(1, x.e.props.TimeScale));
      const lf = Math.max(0, 1 - x.t / LIGHT_LIFE);
      x.light.intensity = 30 * lf * lf;
      if (x.t >= LIGHT_LIFE) {
        if (x.entry) this.localLights.removeExternal(x.entry);
        x.light.dispose(); this.live.splice(this.live.indexOf(x), 1);
      }
    }
  }
}
