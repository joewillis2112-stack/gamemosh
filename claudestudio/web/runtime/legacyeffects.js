// Fire, Smoke and Sparkles (web/datamodel.js; classes/Fire.yaml, Smoke.yaml, Sparkles.yaml): "preconfigured
// particle-emitting classes", drawn as particle emitters of the runtime's own (runtime/particles.js own: no script
// can reach them) at a small host that follows the effect's parent each frame, so the particles come "from the center
// of the parent" (or the Attachment's place and turn) and are left behind as it moves. As the docs say: Fire is two
// emitters, the larger particles in Color, the smaller inner ones in SecondaryColor with LightEmission 1 and a longer
// life; Heat (-25 to 25) is how fast they go and which way (+Y or -Y), and pulls the inner ones; Size (2 to 30) sizes
// the flames, "somewhat smaller" than that in studs. Smoke: Color, Opacity (0 invisible, 1 its texture's own
// partial alpha), RiseVelocity (-25 to 25: speed and direction), Size (0.1 to 100) "more than twice as large" in
// studs. Sparkles: SparkleColor (Color the same), with a faint shift toward green and red, partly additive.
// Enabled false stops new particles (the old ones finish); leaving the parent clears them at once; TimeScale slows
// them; LocalTransparencyModifier fades them. OURS: every rate, lifetime, speed and size curve (Roblox gives none).
// ForceField (classes/ForceField.yaml), while Visible: "a particle effect", from the part named UpperTorso of a Model
// whose Humanoid named Humanoid is R15, else from its Torso (here then the other torso, then its PrimaryPart), or from
// the BasePart it's under.
import { NumberRange, NumberSequence, ColorSequence, C3, V3, V2, isA } from '../datamodel.js';
import { CF } from '../cframe.js';

const MOTE = 'studio://textures/particles/mote', FIRE = 'rbxasset://textures/particles/fire_main.dds', SMOKE = 'rbxasset://textures/particles/smoke_main.dds', SPARKLE = 'rbxasset://textures/particles/sparkles_main.dds';
const KINDS = new Set(['Fire', 'Smoke', 'Sparkles', 'ForceField']);
const en = v => (v && v.name) || v;
const clamp = (v, a, b) => Math.min(b, Math.max(a, +v || 0));
const ns = k => new NumberSequence(k.map(([t, v, e = 0]) => [t, v, e]));
const c3 = c => new C3(c.r, c.g, c.b), mix = (a, b, f) => new C3(a.r + (b.r - a.r) * f, a.g + (b.g - a.g) * f, a.b + (b.b - a.b) * f);

// The emitters' properties for an effect now.
function emitters(inst) {
  const P = inst.props, L = clamp(P.LocalTransparencyModifier, 0, 1), ts = clamp(P.TimeScale, 0, 1);
  const tr = k => ns(k.map(([t, v]) => [t, 1 - (1 - v) * (1 - L)]));
  const base = { Enabled: !!P.Enabled, TimeScale: ts, Rotation: new NumberRange(0, 360), LightInfluence: 0 };
  if (inst.ClassName === 'Fire') {
    const s = clamp(P.Size, 2, 30), h = clamp(P.Heat, -25, 25), a = Math.abs(h), dir = h < 0 ? 'Bottom' : 'Top';
    return [
      { ...base, Texture: FIRE, Color: ColorSequence.of(c3(P.Color)), LightEmission: 0.6, Brightness: 1.3, Rate: 50 + 3 * s, Lifetime: new NumberRange(0.6, 1),
        Speed: new NumberRange(0.5 + a * 0.3, 1 + a * 0.5), Acceleration: new V3(0, h * 0.6, 0), Drag: 0.8, SpreadAngle: new V2(14, 14), EmissionDirection: dir,
        RotSpeed: new NumberRange(-40, 40), Size: ns([[0, s * 0.45, s * 0.06], [0.3, s * 0.52], [1, s * 0.15]]), Transparency: tr([[0, 0.45], [0.25, 0.2], [1, 1]]) },
      { ...base, Texture: FIRE, Color: ColorSequence.of(c3(P.SecondaryColor)), LightEmission: 1, Brightness: 1.6, Rate: 22 + s, Lifetime: new NumberRange(1, 1.6),
        Speed: new NumberRange(0.5 + a * 0.3, 1 + a * 0.5), Acceleration: new V3(0, h * 0.8, 0), SpreadAngle: new V2(6, 6), EmissionDirection: dir,
        RotSpeed: new NumberRange(-20, 20), Size: ns([[0, s * 0.24], [1, s * 0.05]]), Transparency: tr([[0, 0.3], [1, 1]]) },
    ];
  }
  if (inst.ClassName === 'Smoke') {
    const s = clamp(P.Size, 0.1, 100), rv = clamp(P.RiseVelocity, -25, 25), op = clamp(P.Opacity, 0, 1);
    return [{ ...base, Texture: SMOKE, Color: ColorSequence.of(c3(P.Color)), LightEmission: 0, LightInfluence: 1, Brightness: 1, Rate: 16, Lifetime: new NumberRange(4, 6),
      Speed: new NumberRange(Math.abs(rv) * 0.8, Math.abs(rv) * 1.2), EmissionDirection: rv < 0 ? 'Bottom' : 'Top', SpreadAngle: new V2(15, 15),
      RotSpeed: new NumberRange(-15, 15), Size: ns([[0, s * 1.5, s * 0.3], [1, s * 4, s * 0.5]]), Transparency: tr([[0, 1], [0.1, 1 - op * 0.8], [0.6, 1 - op * 0.6], [1, 1]]) }];
  }
  if (inst.ClassName === 'ForceField') // OURS, the look (not Roblox's blue glints): warm gold rings drifting up from a shell round the body, riding with it
    return [{ Enabled: true, TimeScale: 1, Texture: MOTE, Shape: 'Sphere', ShapeStyle: 'Surface', ShapeInOut: 'Inward', Speed: new NumberRange(0.1, 0.4), Lifetime: new NumberRange(0.9, 1.6),
      Rate: 45, LockedToPart: true, Acceleration: new V3(0, 1.6, 0), Color: new ColorSequence([[0, new C3(1, 0.86, 0.5)], [1, new C3(1, 0.55, 0.42)]]), LightEmission: 1, Brightness: 1.5, LightInfluence: 0,
      Rotation: new NumberRange(0, 360), Size: ns([[0, 0.25, 0.08], [0.4, 0.45], [1, 0.1]]), Transparency: ns([[0, 1], [0.25, 0.2], [1, 1]]) }];
  const c = c3(P.SparkleColor);
  return [{ ...base, Texture: SPARKLE, Color: new ColorSequence([[0, c], [0.5, mix(c, new C3(0.4, 1, 0.4), 0.15)], [1, mix(c, new C3(1, 0.4, 0.4), 0.15)]]), LightEmission: 0.6, Brightness: 2,
    Rate: 28, Lifetime: new NumberRange(0.8, 1.4), Speed: new NumberRange(2, 4), Shape: 'Sphere', Acceleration: new V3(0, 1, 0), Drag: 0.8,
    RotSpeed: new NumberRange(-180, 180), Size: ns([[0, 0.7, 0.15], [0.6, 0.55], [1, 0]]), Transparency: tr([[0, 0], [1, 0.3]]) }];
}

export class LegacyEffects {
  constructor(dm, particles) {
    Object.assign(this, { dm, particles });
    this.items = new Map(); // Fire | Smoke | Sparkles -> { host, list: [ParticleEmitter] }
    this.dirty = true;
    dm.watch((inst, key) => { if (!inst || key === 'Parent' || KINDS.has(inst.ClassName)) this.dirty = true; });
  }
  // Effects that draw: in the Workspace under a BasePart, or an Attachment of one (a visible ForceField: a Model too).
  collect() {
    const out = [], ok = p => p && (isA(p.ClassName, 'BasePart') && p.ClassName !== 'Terrain' || (isA(p.ClassName, 'Attachment') && p.parent && isA(p.parent.ClassName, 'BasePart')));
    const take = c => c.ClassName === 'ForceField' ? c.props.Visible && (ok(c.parent) && !isA(c.parent.ClassName, 'Attachment') || c.parent.ClassName === 'Model') : ok(c.parent);
    const walk = i => { for (const c of i.children) { if (KINDS.has(c.ClassName) && take(c)) out.push(c); walk(c); } };
    walk(this.dm.workspace);
    return out;
  }
  drop(inst) { const it = this.items.get(inst); if (!it) return; for (const pe of it.list) this.particles.disown(pe); this.items.delete(inst); }
  sync() {
    this.dirty = false;
    const want = new Set(this.collect());
    for (const inst of [...this.items.keys()]) if (!want.has(inst) || this.items.get(inst).of !== inst.parent) this.drop(inst); // gone, or moved: its particles go with it
    for (const inst of want) {
      let it = this.items.get(inst);
      const props = emitters(inst);
      if (!it || it.list.length !== props.length) {
        this.drop(inst);
        const host = this.dm.create('Part'); host.props.Size = inst.ClassName === 'ForceField' ? new V3(5, 6, 5) : new V3(0.05, 0.05, 0.05); host.props.Anchored = true;
        it = { host, of: inst.parent, list: props.map(() => { const pe = this.dm.create('ParticleEmitter'); pe.parent = host; host.children.push(pe); return pe; }) };
        this.items.set(inst, it);
        this.place(inst, it);
        it.list.forEach(pe => this.particles.own(pe));
      }
      it.list.forEach((pe, i) => Object.assign(pe.props, props[i]));
    }
  }
  place(inst, it) {
    const p = this.source(inst);
    it.host.props.CFrame = !p ? it.host.props.CFrame : isA(p.ClassName, 'Attachment') ? this.dm.attachmentWorld(p).WorldCFrame : p.props.CFrame || new CF();
  }
  // Where an effect comes from: its parent, or a ForceField's Model's torso.
  source(inst) {
    const p = inst.parent;
    if (inst.ClassName !== 'ForceField' || p.ClassName !== 'Model') return p;
    const hum = p.children.find(c => c.ClassName === 'Humanoid' && c.props.Name === 'Humanoid'), names = hum && en(hum.props.RigType) === 'R15' ? ['UpperTorso', 'Torso'] : ['Torso', 'UpperTorso'];
    for (const n of names) { const q = p.children.find(c => c.props.Name === n && isA(c.ClassName, 'BasePart')); if (q) return q; }
    return p.props.PrimaryPart || null;
  }
  // Each frame, before the particles: the hosts follow their parents.
  update() {
    if (this.dirty) this.sync();
    for (const [inst, it] of this.items) this.place(inst, it);
  }
}
