// The player's character: a Havok character controller with Roblox's
// numbers, a blocky CC0 model, and an animator that blends clips from the
// rest pose every frame (a clip never inherits another clip's pose).
import { SceneLoader } from '@babylonjs/core/Loading/sceneLoader.js';
import { Vector3, Quaternion } from '@babylonjs/core/Maths/math.js';
import { PhysicsCharacterController } from '@babylonjs/core/Physics/v2/characterController.js';
import { PhysicsRaycastResult } from '@babylonjs/core/Physics/physicsRaycastResult.js';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode.js';
import { POSES, poseRotations, posePeriod } from './poses.js';
import { applySkin } from './skin.js';
import { r15Rig, loadR15Clips, addR15Clips, overlayR15 } from './r15clips.js';
import { colorGroup, toLinear } from './bodygen.js';
import { nodeOfJoint, offsetToNode } from '../animation.js';
import '@babylonjs/loaders/glTF/2.0/index.js';

const NONE = new Set();
const PUSH_FORCE = 10000;

export const HUMANOID = {
  WalkSpeed: 16,      // studs/s
  JumpPower: 50,      // studs/s upward
  Height: 5,          // studs
  MaxSlopeAngle: 89,  // degrees; Roblox's documented default ("climb pretty much any slope")
  StepUp: 0.8,        // studs walked over seamlessly. Roblox's is undocumented; its forum says ~0.8
                      // seamless, 1 with a slight hop, taller needs a jump. Measured here (slopes
                      // scenario): 0.8 full speed, 1.0 at 93%, 1.2 at 63%, 1.5+ blocked.
  SnapDown: 1.3,      // studs the feet follow the floor down (stairs, slopes) before it counts as falling
  Spring: 20,         // 1/s, how fast the body settles onto the floor height
  AutoJumpEnabled: true, // touch only, as in Roblox: jump when walking into something jumpable
  Radius: 1,          // capsule radius, studs
  TurnRate: 14,       // 1/s, how fast the body turns toward the move direction
  Accel: 30,          // 1/s, ground velocity response (snappy, not instant)
  AirAccel: 10,       // 1/s
};

const UP = new Vector3(0, 1, 0);

// ------------------------------------------------------------------ animator
// Samples clips itself: each frame every animated node starts at rest, then
// clips are mixed by weight. Positions lerp; rotations nlerp on the shortest arc.
export class Animator {
  constructor(res) {
    this.nodes = res.transformNodes.concat(res.meshes);
    this.rest = new Map(this.nodes.map(n => [n, {
      p: n.position.clone(),
      q: (n.rotationQuaternion || Quaternion.FromEulerVector(n.rotation)).clone(),
      s: n.scaling.clone(),
    }]));
    this.nodes.forEach(n => { if (!n.rotationQuaternion) n.rotationQuaternion = Quaternion.FromEulerVector(n.rotation); });
    this.clips = {};
    for (const g of res.animationGroups) {
      g.stop();
      const fps = g.targetedAnimations[0] ? g.targetedAnimations[0].animation.framePerSecond : 60;
      this.clips[g.name] = { channels: g.targetedAnimations.map(t => ({ target: t.target, path: t.animation.targetProperty, anim: t.animation })), from: g.from, to: g.to, fps, loop: true };
    }
    this.layers = []; // { clip, time, weight, target, speed }
    this.fade = 0.15; // set by play(); a default so a pose measured before any play() isn't NaN
  }

  // A pose as a clip. `at(t)` gives { nodeName: Quaternion } at time t (s);
  // a pose that sways loops over `period` seconds, a still one holds.
  addPose(name, at, period = 0) {
    const channels = [];
    for (const nodeName of Object.keys(at(0))) {
      const target = this.nodes.find(n => n.name === nodeName);
      if (target) channels.push({ target, path: 'rotationQuaternion', at: t => at(t)[nodeName] });
    }
    this.clips[name] = { channels, from: 0, to: period * 60, fps: 60, loop: period > 0 };
  }

  duration(name) { const c = this.clips[name]; return (c.to - c.from) / c.fps; }

  // Make `name` the target clip; others fade out over `fade` seconds.
  play(name, fade = 0.15, speed = 1) {
    let l = this.layers.find(l => l.clip === name);
    if (!l) { l = { clip: name, time: 0, weight: 0 }; this.layers.push(l); }
    l.speed = speed;
    for (const o of this.layers) o.target = o === l ? 1 : 0;
    this.fade = Math.max(fade, 1e-3);
    this.current = name;
  }

  update(dt) {
    // Advance and fade layers.
    for (const l of this.layers) {
      const c = this.clips[l.clip];
      const len = (c.to - c.from) / c.fps;
      l.time += dt * (l.speed || 1);
      if (len > 0) l.time = c.loop ? l.time % len : Math.min(l.time, len);
      const step = this.fade > 0 ? dt / this.fade : 1;
      l.weight = l.target > l.weight ? Math.min(l.target, l.weight + step) : Math.max(l.target, l.weight - step);
    }
    this.layers = this.layers.filter(l => l.weight > 0 || l.target > 0);
    const total = this.layers.reduce((a, l) => a + l.weight, 0) || 1;

    // Start from rest.
    const acc = new Map();
    for (const n of this.nodes) {
      const r = this.rest.get(n);
      acc.set(n, { p: r.p.clone(), q: r.q.clone(), s: r.s.clone(), pw: 0, qw: 0, P: Vector3.Zero(), Q: new Quaternion(0, 0, 0, 0) });
    }
    for (const l of this.layers) {
      const w = l.weight / total;
      if (w <= 0) continue;
      const c = this.clips[l.clip];
      const frame = c.from + l.time * c.fps;
      for (const ch of c.channels) {
        const a = acc.get(ch.target);
        if (!a) continue;
        const v = ch.at ? ch.at(l.time) : ch.anim.evaluate(frame);
        if (ch.path === 'position') { a.P.addInPlace(v.scale(w)); a.pw += w; }
        else if (ch.path === 'rotationQuaternion') {
          const q = v.clone();
          if (Quaternion.Dot(q, a.Q.lengthSquared() > 0 ? a.Q : a.q) < 0) q.scaleInPlace(-1);
          a.Q.addInPlace(q.scale(w)); a.qw += w;
        }
      }
    }
    for (const [n, a] of acc) {
      // Channels not animated by every layer keep rest for the remaining weight.
      const p = a.pw > 0 ? a.p.scale(1 - a.pw).add(a.P) : a.p;
      let q = a.q;
      if (a.qw > 0) {
        const restPart = a.q.clone();
        if (Quaternion.Dot(restPart, a.Q) < 0) restPart.scaleInPlace(-1);
        q = a.Q.add(restPart.scale(1 - a.qw)).normalize();
      }
      n.position.copyFrom(p);
      n.rotationQuaternion.copyFrom(q);
      n.scaling.copyFrom(a.s);
    }
  }

  // On top of whatever update() posed: keyframe-animation joint offsets
  // (animation.js's animatedJoints: joint -> { cf, w }), each taking share w
  // of its node from the pose below. `scale` is studs per model unit.
  overlay(joints, scale) {
    for (const [name, { cf, w }] of joints) {
      const n = this.byName(nodeOfJoint(name));
      if (!n || w <= 0) continue;
      const r = this.rest.get(n), o = offsetToNode(cf);
      const q = r.q.multiply(new Quaternion(...o.q));
      const p = r.p.add(new Vector3(o.p[0], o.p[1], o.p[2]).scale(1 / scale));
      if (w >= 1) { n.rotationQuaternion.copyFrom(q); n.position.copyFrom(p); continue; }
      n.rotationQuaternion.copyFrom(Quaternion.Slerp(n.rotationQuaternion, q, w));
      n.position.copyFrom(Vector3.Lerp(n.position, p, w));
    }
  }
  byName(name) {
    if (!this.names) this.names = new Map(this.nodes.map(n => [n.name, n]));
    return this.names.get(name);
  }
}

// The ground speed at which `clip`, played at rate 1, doesn't slide its feet.
// These blocky legs swing like scissors, so a sole touches the ground only as
// the leg passes under the hip; there its speed relative to the body must
// equal the body's. That speed is r·dθ/dt at the crossing, r being the
// hip-to-sole distance (studs) and θ the leg's swing angle about X.
function clipGroundSpeed(anim, clipName, legName, r) {
  const c = anim.clips[clipName];
  const leg = c && c.channels.find(ch => ch.target.name === legName && ch.path === 'rotationQuaternion');
  if (!leg) return 0;
  const rest = anim.rest.get(leg.target).q;
  const angle = f => {
    const q = Quaternion.Inverse(rest).multiply(leg.anim.evaluate(f));
    return 2 * Math.atan2(q.w < 0 ? -q.x : q.x, Math.abs(q.w)); // q and -q are the same turn
  };
  const df = 0.25, rates = [];
  for (let f = c.from; f + df <= c.to; f += df) {
    const a0 = angle(f), a1 = angle(f + df);
    if (Math.sign(a0) !== Math.sign(a1)) rates.push(Math.abs(a1 - a0) / df * c.fps);
  }
  return rates.length ? r * rates.reduce((x, y) => x + y) / rates.length : 0;
}

// The times (s) in a walk-type clip when a sole passes under the hip, which is
// when it touches the ground: where the leg's swing angle changes sign.
function clipContacts(anim, clipName, legName) {
  const c = anim.clips[clipName];
  const leg = c && c.channels.find(ch => ch.target.name === legName && ch.path === 'rotationQuaternion');
  if (!leg) return [];
  const rest = anim.rest.get(leg.target).q;
  const angle = f => { const q = Quaternion.Inverse(rest).multiply(leg.anim.evaluate(f)); return 2 * Math.atan2(q.w < 0 ? -q.x : q.x, Math.abs(q.w)); };
  const out = [];
  for (let f = c.from; f + 0.25 <= c.to; f += 0.25) if (Math.sign(angle(f)) !== Math.sign(angle(f + 0.25))) out.push((f + 0.125 - c.from) / c.fps);
  return out;
}

// Each body part as a box that follows its node: a rigid part's own mesh
// bounds, or, for a skinned body (character maker stage 2), the box its joint
// carries in the file's extras. Poses, soles and footprints are measured on
// these, so both kinds of character measure the same way.
function partBoxes(res) {
  const out = [];
  const add = (name, node, min, max) => out.push({
    name, node,
    corners() {
      node.computeWorldMatrix(true);
      const m = node.getWorldMatrix(), c = [];
      for (const x of [min.x, max.x]) for (const y of [min.y, max.y]) for (const z of [min.z, max.z]) c.push(Vector3.TransformCoordinates(new Vector3(x, y, z), m));
      return c;
    },
    // The centre of the lowest face, in world space.
    sole() { node.computeWorldMatrix(true); return Vector3.TransformCoordinates(new Vector3((min.x + max.x) / 2, min.y, (min.z + max.z) / 2), node.getWorldMatrix()); },
  });
  for (const m of res.meshes) {
    if (!m.getTotalVertices() || m.skeleton) continue;
    const b = m.getBoundingInfo().boundingBox;
    add(m.name, m, b.minimum.clone(), b.maximum.clone());
  }
  for (const n of res.transformNodes) {
    const box = n.metadata && n.metadata.gltf && n.metadata.gltf.extras && n.metadata.gltf.extras.part;
    if (box) add(n.name, n, Vector3.FromArray(box.min), Vector3.FromArray(box.max));
  }
  return out;
}

// ------------------------------------------------------------------ character
export class Character {
  /** url: a .glb's URL, or a File/Blob holding one (a rigged character handed over by the maker). */
  static async load(scene, url, shadows, spawn) {
    const { res, rig, clips } = await Character.loadRes(scene, url);
    return new Character(scene, res, shadows, spawn, { rig, clips });
  }
  /** A body file loaded: { res, rig, clips } (an R15 body, whose part nodes carry their joints, plays
   *  Roblox's R15 clips: runtime/r15clips.js). For the constructor, or setBody. */
  static async loadRes(scene, url) {
    let res;
    if (typeof url === 'string') { const cut = url.lastIndexOf('/') + 1; res = await SceneLoader.ImportMeshAsync('', url.slice(0, cut), url.slice(cut), scene); }
    else res = await SceneLoader.ImportMeshAsync('', '', url, scene, null, '.glb');
    const rig = r15Rig(res), clips = rig ? await loadR15Clips() : null;
    return { res, rig, clips };
  }

  constructor(scene, res, shadows, spawn, { rig = null, clips = null } = {}) {
    this.scene = scene;
    this.shadows = shadows;
    // This character's numbers: Roblox's defaults, overridden live from its
    // Humanoid (WalkSpeed, JumpPower, ...) by bindHumanoid.
    this.p = { ...HUMANOID };
    const H = this.p;
    // Visual: the glTF root under a holder we move and turn; feet at holder origin.
    this.holder = new TransformNode('character', scene);
    this.on = {}; // event hooks: step(), jump(), land(fallSpeed)
    this.setBody(res, { rig, clips });

    // Physics, Roblox's way: the body hovers. The collision capsule starts
    // StepUp above the feet, and floor rays plus a spring hold it at that
    // height. So anything lower than StepUp is walked over, stairs and slopes
    // are followed smoothly, and only taller things block.
    this.ctrl = new PhysicsCharacterController(Vector3.Zero(), { capsuleHeight: this.capH, capsuleRadius: H.Radius }, scene);
    this.ctrl.maxSlopeCosine = Math.cos(H.MaxSlopeAngle * Math.PI / 180);
    this.ctrl.maxStepHeight = 0; // stepping is the hover spring's job
    this.ctrl.maxCharacterSpeedForSolver = 300; // default 10 would cap walking and jumping
    this.visible = true;
    this.yaw = 0;          // facing, radians; 0 = +Z
    this.moveDir = Vector3.Zero();
    this.jumpHeld = false;
    this.state = 'idle';
    this.grounded = false;
    this.velocity = Vector3.Zero();
    this.floorVel = Vector3.Zero();
    this.vy = 0;
    this.ray = new PhysicsRaycastResult();
    this.teleport(spawn ? spawn.clone() : Vector3.Zero());
  }

  /** The drawn body: a loaded glTF (`res`), with an R15 body's rig and clips (runtime/r15clips.js). Called
   *  again, it replaces the body in place (Humanoid:ApplyDescriptionAsync): the old one is disposed, the
   *  new one stands where it stood, its capsule the new height. */
  setBody(res, { rig = null, clips = null } = {}) {
    const H = this.p, old = this.res;
    const at = old ? new Vector3(this.holder.position.x, this.footY, this.holder.position.z) : null; // (with the old capsule)
    this.rig = rig; // an R15 body's parts (runtime/r15clips.js), or null (the blocky R6-like model)
    const root = res.meshes[0];
    root.computeWorldMatrix(true);
    const { min, max } = root.getHierarchyBoundingVectors(true); // (in the file's own space: not yet under the holder)
    root.parent = this.holder;
    // An R15 body's file is in studs and keeps its height (bodies differ: a description's HeightScale, a
    // tall shape); other models are drawn 5 studs tall.
    H.Height = rig ? max.y - min.y : HUMANOID.Height;
    this.modelScale = rig ? 1 : H.Height / (max.y - min.y);
    root.scaling.scaleInPlace(this.modelScale);
    root.position.y -= min.y * this.modelScale;
    res.meshes.forEach(m => { if (m.getTotalVertices() > 0) { this.shadows.addShadowCaster(m); m.receiveShadows = true; } });

    this.anim = new Animator(res);
    // The model's parts meet face to face: each leg's outer side lies in the
    // torso's side plane, and the arms' inner faces in the legs' outer planes.
    // A leg swings about that axis, so its face stays in the torso's plane, and
    // where they overlap on screen the two z-fight in stripes (seen at the hip
    // when running). Narrow the legs 2% and move the arms out a hair (0.02
    // model units, ~0.01 stud): invisible, and no visible faces coincide.
    for (const n of this.anim.nodes) {
      const r = this.anim.rest.get(n);
      if (/^arm-(left|right)$/.test(n.name)) r.p.x += Math.sign(r.p.x) * 0.02;
      if (/^leg-(left|right)$/.test(n.name)) r.s.x *= 0.98;
    }
    // Jump and fall: held poses (the pack has no clips), shared with the turntable gate.
    const restOf = name => { const n = this.anim.nodes.find(n => n.name === name); return n && this.anim.rest.get(n).q; };
    if (rig) addR15Clips(this.anim, rig, clips); // Roblox's own idle, walk, run, jump, fall... about each joint
    else for (const name of Object.keys(POSES)) this.anim.addPose(name, t => poseRotations(name, restOf, t), posePeriod(name));
    // Hip-to-sole distance in studs: the leg's pivot height (soles are at y 0).
    const leg = rig ? rig.get('LeftUpperLeg').node : res.transformNodes.concat(res.meshes).find(n => n.name === 'leg-left');
    this.holder.computeWorldMatrix(true); root.computeWorldMatrix(true); leg.computeWorldMatrix(true);
    // (An R15 leg's node is its middle: the hip is its joint, C1, in its frame.)
    const hip = rig ? Vector3.TransformCoordinates(new Vector3(rig.get('LeftUpperLeg').c1.x, rig.get('LeftUpperLeg').c1.y, rig.get('LeftUpperLeg').c1.z), leg.getWorldMatrix()) : leg.getAbsolutePosition();
    this.legLength = hip.y - this.holder.position.y;
    // The HumanoidRootPart's centre above the soles: R6's 3, or an R15 body's own root node.
    this.rootHeight = rig ? rig.get('HumanoidRootPart').node.getAbsolutePosition().y - this.holder.position.y : 3;
    this.parts = partBoxes(res);
    const legs = this.parts.filter(b => (rig ? /^(Left|Right)Foot$/ : /^leg-(left|right)$/).test(b.name));
    this.walkNatural = this.soleGroundSpeed('walk', legs) || clipGroundSpeed(this.anim, 'walk', 'leg-left', this.legLength);
    this.sprintNatural = this.soleGroundSpeed('sprint', legs) || clipGroundSpeed(this.anim, 'sprint', 'leg-left', this.legLength);
    // Footsteps: when a sole passes under the hip (R6-like legs' swing sign), or for an R15 body when a
    // sole comes down to the ground (soleContacts).
    this.contacts = rig ? { walk: this.soleContacts('walk', legs), sprint: this.soleContacts('sprint', legs) } : { walk: clipContacts(this.anim, 'walk', 'leg-left'), sprint: clipContacts(this.anim, 'sprint', 'leg-left') };
    if (this.anim.clips.die) this.anim.clips.die.loop = false; // plays once and holds
    this.deadBox = this.anim.clips.die ? this.measurePose('die', this.anim.duration('die'), this.parts) : null;
    this.anim.play(this.dead && this.anim.clips.die ? 'die' : 'idle', 0); // (the next step picks the state's clip)
    this.capH = Math.max(2 * H.Radius + 0.1, H.Height - H.StepUp); // (a capsule no shorter than its two caps)
    this.res = res;
    this.meshes = res.meshes;
    if (old) {
      for (const m of old.meshes.slice()) m.dispose(false, true);
      for (const n of old.transformNodes) n.dispose();
      for (const k of old.skeletons || []) k.dispose();
      // The capsule the new height, the feet where they were.
      this.ctrl.setShapeOptions({ capsuleHeight: this.capH, capsuleRadius: H.Radius }, false);
      if (this.seat) { this.capsuleMasks = null; this.capsuleSolid(false); } // (a new shape: off again while seated)
      this.groupKey = null; // (a new shape: its group masks again: runtime/players.js)
      this.ctrl.setPosition(new Vector3(at.x, at.y + H.StepUp + this.capH / 2, at.z));
      this.applyVisibility();
      this.place();
    }
  }

  /** A generated body's six colours, live (BodyColors): { Head: [r, g, b], Torso, ... } in sRGB 0-1, written
   *  into its vertex colours (a rigid part's mesh is one part; a skinned body's says which vertices are
   *  whose: runtime/bodygen.js colorRanges). Groups not given keep theirs. */
  setColors(colors) {
    this.colors = { ...this.colors, ...colors };
    if (this.bodyParams) this.bodyParams = { ...this.bodyParams, colors: { ...this.colors } }; // (a rebuild keeps them)
    const lin = g => colors[g] && colors[g].map(toLinear);
    for (const m of this.meshes) {
      const c = m.getVerticesData && m.getVerticesData('color'); if (!c) continue;
      const x = m.metadata && m.metadata.gltf && m.metadata.gltf.extras;
      const runs = x && x.colorRanges ? x.colorRanges : x && x.r15 ? [[colorGroup(x.r15.part), 0, c.length / 4]] : [];
      for (const [g, first, count] of runs) { const v = lin(g); if (v) for (let i = first; i < first + count; i++) { c[i * 4] = v[0]; c[i * 4 + 1] = v[1]; c[i * 4 + 2] = v[2]; } }
      m.setVerticesData('color', c, true);
    }
  }

  /** Wear a skin made for this model (runtime/charmaker.js): only the texture changes. */
  setSkin(url) { return applySkin(this.scene, this.meshes, url); }

  /** Put the feet at `foot` (world), standing still. */
  teleport(foot, yaw = this.yaw) {
    this.ctrl.setPosition(new Vector3(foot.x, foot.y + this.p.StepUp + this.capH / 2, foot.z));
    this.ctrl.setVelocity(Vector3.Zero());
    this.vy = 0; this.yaw = yaw; this.grounded = true; this.airTime = 0; this.justJumped = 0; this.jumpAnim = 0;
    this.place();
  }

  // The box a clip's pose occupies at time `t`, in the character's own frame
  // (feet at the origin, facing +Z): {min, max} in studs.
  measurePose(clip, t, meshes = this.parts) {
    if (!this.anim.clips[clip]) return null;
    this.anim.layers = [{ clip, time: t, weight: 1, target: 1, speed: 0 }];
    this.anim.update(0);
    const inv = this.holder.computeWorldMatrix(true).clone().invert();
    const min = new Vector3(Infinity, Infinity, Infinity), max = min.scale(-1);
    for (const b of meshes) for (const c of b.corners()) {
      const l = Vector3.TransformCoordinates(c, inv);
      min.minimizeInPlace(l); max.maximizeInPlace(l);
    }
    this.anim.layers = [];
    return { min, max };
  }

  // A walk-type clip's no-slip ground speed at rate 1, measured from the pose:
  // follow each sole (the centre of its leg's lowest face) in the character's
  // frame at 240 Hz, and at each lowest point (refined between samples) take
  // its backward speed. The body must move at that speed for a planted foot to
  // stay put. (Averaging the legs' swing rates at their crossings was ~5% low:
  // the forward swing and the planted sweep run at different rates.)
  // Also keeps the backward-sweeping sole's speed through the whole cycle
  // (this.soleSpeed[clip]), for the per-phase playback rate in step().
  // The times (s) in a clip when a sole comes down: each foot's sole, sampled through the clip, crossing
  // down to within 0.05 studs of its lowest (for any rig: the R15 clips' feet lift and plant).
  soleContacts(clip, feet) {
    if (!this.anim.clips[clip] || !feet.length) return [];
    const len = this.anim.duration(clip), n = Math.max(8, Math.round(len * 120)), dt = len / n;
    const inv = this.holder.computeWorldMatrix(true).clone().invert(), ys = [];
    for (let i = 0; i < n; i++) {
      this.anim.layers = [{ clip, time: i * dt, weight: 1, target: 1, speed: 0 }];
      this.anim.update(0);
      ys.push(feet.map(b => Vector3.TransformCoordinates(b.sole(), inv).y));
    }
    this.anim.layers = [];
    const out = [];
    feet.forEach((_, k) => {
      const low = Math.min(...ys.map(y => y[k])), near = i => ys[(i + n) % n][k] <= low + 0.05;
      for (let i = 0; i < n; i++) if (near(i) && !near(i - 1)) out.push(i * dt);
    });
    return out.sort((a, b) => a - b);
  }

  soleGroundSpeed(clip, legs) {
    if (!this.anim.clips[clip] || !legs.length) return 0;
    const len = this.anim.duration(clip), n = Math.round(len * 240), dt = len / n;
    const inv = this.holder.computeWorldMatrix(true).clone().invert();
    const soles = [];
    for (let i = 0; i <= n + 1; i++) {
      this.anim.layers = [{ clip, time: (i * dt) % len, weight: 1, target: 1, speed: 0 }];
      this.anim.update(0);
      soles.push(legs.map(b => Vector3.TransformCoordinates(b.sole(), inv)));
    }
    this.anim.layers = [];
    // The speed to hold the clip to at each phase: on the ground (the lower
    // sole within 0.05 studs) the backward-sweeping sole's speed; in the air
    // (above 0.3) nothing is planted, so play at the clip's mean rate; blended
    // smoothly between, so the legs don't jerk.
    const u = new Float32Array(n), lows = [];
    for (let i = 0; i < n; i++) {
      const sweep = Math.max(...legs.map((_, k) => -(soles[i + 1][k].z - soles[i][k].z) / dt));
      const low = Math.min(...legs.map((_, k) => soles[i][k].y)) - Math.min(...soles.flat().map(p => p.y));
      lows.push(low);
      u[i] = sweep; // finished below, once the mean planted speed is known
    }
    const prof = { u, dt, lows };
    const speeds = [];
    for (let i = 1; i <= n; i++) legs.forEach((_, k) => {
      const y = j => soles[j][k].y, z = j => soles[j][k].z;
      if (!(y(i) <= y(i - 1) && y(i) < y(i + 1))) return;
      const den = y(i - 1) - 2 * y(i) + y(i + 1);
      const off = den > 1e-12 ? Math.max(-0.5, Math.min(0.5, (y(i - 1) - y(i + 1)) / (2 * den))) : 0;
      const a = (z(i) - z(i - 1)) / dt, b = (z(i + 1) - z(i)) / dt, vz = a + (b - a) * (off + 0.5);
      if (vz < 0) speeds.push(-vz); // planted: sweeping backward (the character faces +Z)
    });
    const natural = speeds.length ? speeds.reduce((x, y) => x + y) / speeds.length : 0;
    for (let i = 0; i < n; i++) {
      const x = Math.min(1, Math.max(0, (0.3 - lows[i]) / 0.25)), w = x * x * (3 - 2 * x); // 1 on the ground, 0 in the air
      u[i] = natural + (Math.max(u[i], 0.4 * natural) - natural) * w;
    }
    (this.soleSpeed ||= {})[clip] = { u, dt };
    return natural;
  }

  // How far the current (dying) pose reaches below the soles, in studs.
  deadLift() {
    let low = 0;
    this.holder.computeWorldMatrix(true);
    const base = this.holder.position.y;
    for (const b of this.parts) for (const c of b.corners()) low = Math.min(low, c.y - base);
    this.lift = Math.max(this.lift || 0, -low); // never sink back once lifted
    return this.lift;
  }

  /** Back to life at `foot`: standing, idle, facing `yaw`. */
  respawn(foot, yaw = 0) {
    this.dead = false;
    this.lift = 0;
    this.anim.layers = [];
    this.anim.play('idle', 0);
    this.teleport(foot, yaw);
  }

  get footY() { return this.ctrl.getPosition().y - this.capH / 2 - this.p.StepUp; }

  // The floor under the body: physics rays (so CanCollide=false parts don't
  // count) from the capsule centre and four points around it, down past the
  // feet. Returns the highest walkable hit at most StepUp above the feet.
  // A TrussPart within reach ahead (toward the input; while climbing, toward the truss held): physics rays at the
  // feet, the waist and the chest. { dir (unit, toward it, flat), gap (from the capsule's surface), part } or null.
  climbProbe() {
    const H = this.p, c = this.ctrl.getPosition(), foot = this.footY, eng = this.scene.getPhysicsEngine();
    let d = this.climbing && this.climbDir ? this.climbDir : this.moveDir.lengthSquared() > 0.01 ? this.moveDir : new Vector3(Math.sin(this.yaw), 0, Math.cos(this.yaw));
    const l = Math.hypot(d.x, d.z); if (l < 1e-6) return null;
    d = new Vector3(d.x / l, 0, d.z / l);
    const reach = H.Radius + 0.6;
    for (const h of [0.2, H.Height * 0.5, H.Height * 0.85]) {
      const from = new Vector3(c.x, foot + h, c.z);
      eng.raycastToRef(from, from.add(d.scale(reach)), this.ray);
      if (!this.ray.hasHit) continue;
      const node = this.ray.body && this.ray.body.transformNode, part = node && node.metadata && node.metadata.instance;
      if (!part || part.ClassName !== 'TrussPart') continue;
      const n = this.ray.hitNormalWorld, nl = Math.hypot(n.x, n.z);
      const dir = nl > 0.5 ? new Vector3(-n.x / nl, 0, -n.z / nl) : d;
      const dist = Vector3.Distance(from, this.ray.hitPointWorld);
      return { dir, gap: dist - H.Radius, part };
    }
    return null;
  }

  probeFloor() {
    const H = this.p, c = this.ctrl.getPosition(), foot = this.footY;
    const eng = this.scene.getPhysicsEngine();
    const minNy = Math.cos(H.MaxSlopeAngle * Math.PI / 180);
    let best = null;
    const r = H.Radius * 0.7;
    for (const [ox, oz] of [[0, 0], [r, 0], [-r, 0], [0, r], [0, -r]]) {
      eng.raycastToRef(new Vector3(c.x + ox, c.y, c.z + oz), new Vector3(c.x + ox, foot - H.SnapDown - 0.5, c.z + oz), this.ray);
      if (!this.ray.hasHit) continue;
      const y = this.ray.hitPointWorld.y, n = this.ray.hitNormalWorld;
      if (n.y < minNy || y > foot + H.StepUp + 0.05) continue;
      if (!best || y > best.y + 1e-4 || (ox === 0 && oz === 0 && Math.abs(y - best.y) <= 1e-4)) best = { y, n: n.clone(), node: this.ray.body && this.ray.body.transformNode };
    }
    return best;
  }

  // A part's velocity at a world point: linear + angular x (point - centre),
  // as BasePart:GetVelocityAtPosition. Unanchored parts' velocities are copied
  // from physics each frame; anchored ones are whatever a script set (a conveyor).
  floorVelocityAt(part, x, y, z) {
    if (!part || !part.props.AssemblyLinearVelocity) return Vector3.Zero();
    // An anchored part that moved this frame: its measured motion (World.trackMotion).
    // Otherwise its velocity properties (physics for loose parts; a conveyor's set value).
    const P = part.props, k = part.kin, c = P.Position;
    const v = k ? { x: k.v[0], y: k.v[1], z: k.v[2] } : P.AssemblyLinearVelocity, w = k ? { x: k.w[0], y: k.w[1], z: k.w[2] } : P.AssemblyAngularVelocity;
    const rx = x - c.x, ry = y - c.y, rz = z - c.z;
    return new Vector3(v.x + w.y * rz - w.z * ry, v.y + w.z * rx - w.x * rz, v.z + w.x * ry - w.y * rx);
  }

  // Shoving loose parts. Babylon's controller pushes with an impulse worked
  // out after its solver has already stopped the character, so almost nothing
  // moved. Roblox's Humanoid shoves loose parts aside; how hard isn't
  // documented (its forces are special-cased and not tunable). Ours: each
  // loose part we walk into is pushed toward our walking speed with at most
  // PUSH_FORCE (mass units x studs/s²): a 4-stud plastic crate (45 units,
  // 2,600 of friction) slides away briskly; a 4-stud metal block (500 units,
  // 39,000 of friction) doesn't budge.
  push(dt) {
    const wish = this.moveDir;
    if (this.dead || wish.lengthSquared() < 0.01) return;
    // What we're walking into: rays along the walk direction at shin, hip and
    // chest height, reaching just past the capsule. (The controller's own
    // contact list is cleared by the time integrate() returns.)
    const eng = this.scene.getPhysicsEngine(), c = this.ctrl.getPosition(), foot = this.footY;
    const d = wish.normalizeToNew(), reach = this.p.Radius + 0.35, seen = new Set();
    for (const h of [0.6, 2, 3.6]) {
      const from = new Vector3(c.x, foot + h, c.z);
      eng.raycastToRef(from, from.add(d.scale(reach)), this.ray);
      const b = this.ray.hasHit && this.ray.body;
      if (!b || seen.has(b) || b.getMotionType() !== 2 /* dynamic */) continue;
      seen.add(b);
      const want = wish.length() * this.p.WalkSpeed, v = b.getLinearVelocity(), dv = want - (v.x * d.x + v.z * d.z);
      if (dv <= 0) continue;
      const J = Math.min(b.getMassProperties().mass * dv, PUSH_FORCE * dt);
      b.applyImpulse(new Vector3(d.x * J, 0, d.z * J), this.ray.hitPointWorld.clone());
    }
  }

  // Input for this frame: world-space direction (x, z), length <= 1; jump pressed.
  // seekY: a MoveTo's goal height (null for a player's input): swimming heads for it rather than along the camera.
  setInput(dirX, dirZ, jump, touch = false, seekY = null) {
    if (this.dead) { dirX = dirZ = 0; jump = false; }
    this.seekY = seekY;
    this.moveDir.set(dirX, 0, dirZ);
    if (this.moveDir.lengthSquared() > 1) this.moveDir.normalize();
    this.jumpHeld = jump;
    this.touchInput = touch;
  }

  // Auto-jump (touch): walking into something, held back for a moment, and
  // the thing ahead has a top we can land on within jump reach.
  wantsAutoJump(dt, horiz, gravity) {
    const H = this.p;
    const wish = this.moveDir.length();
    const blocked = wish > 0.5 && horiz.length() < 0.5 * wish * H.WalkSpeed;
    this.blockedTime = blocked ? (this.blockedTime || 0) + dt : 0;
    if (!H.AutoJumpEnabled || !this.touchInput || this.blockedTime < 0.1) return false;
    const d = this.moveDir.normalizeToNew(), foot = this.footY, p = this.ctrl.getPosition();
    const reach = H.JumpPower * H.JumpPower / (2 * gravity) - 0.4; // clear it with a little room
    const x = p.x + d.x * (H.Radius + 0.6), z = p.z + d.z * (H.Radius + 0.6);
    this.scene.getPhysicsEngine().raycastToRef(new Vector3(x, foot + reach + 0.5, z), new Vector3(x, foot, z), this.ray);
    if (!this.ray.hasHit) return false;
    const top = this.ray.hitPointWorld.y - foot;
    return top > H.StepUp && top <= reach && this.ray.hitNormalWorld.y > 0.5;
  }

  // Seated (runtime/players.js seats): the body rides rootOf() (where its HumanoidRootPart is welded, a CFrame) in the
  // sit pose, facing the seat's front; a fresh jump asks to get up (wantsUp), and players.js stands it.
  sit(rootOf, stand = false) { this.seat = { rootOf, stand }; this.climbing = false; this.wantsUp = false; this.capsuleSolid(false); } // (stand: carried standing, a skateboard's rider)
  stand(jump) {
    this.seat = null; this.wantsUp = false; this.capsuleSolid(true);
    if (jump) { this.vy = this.p.JumpPower; this.justJumped = 0.1; this.jumpAnim = 0.31; this.grounded = false; this.on.jump && this.on.jump(); }
  }
  // The controller's capsule is an animated Havok body (Babylon's PhysicsCharacterController), which presses on the
  // parts it overlaps: seated, it sits inside its seat, and would push it (a car into the ground). Off while seated.
  capsuleSolid(on) {
    const s = this.ctrl && this.ctrl.shape;
    if (!s) return;
    if (!on) { if (!this.capsuleMasks) this.capsuleMasks = [s.filterMembershipMask, s.filterCollideMask]; s.filterMembershipMask = 0; s.filterCollideMask = 0; }
    else if (this.capsuleMasks) { [s.filterMembershipMask, s.filterCollideMask] = this.capsuleMasks; this.capsuleMasks = null; }
  }
  // The capsule's collision group masks (runtime/players.js: its HumanoidRootPart's CollisionGroup); kept for after a seat.
  setCapsuleMasks(m, c) {
    const s = this.ctrl && this.ctrl.shape;
    if (!s) return;
    if (this.capsuleMasks) this.capsuleMasks = [m, c]; else { s.filterMembershipMask = m; s.filterCollideMask = c; }
  }
  stepSeated(dt) {
    const cf = this.seat.rootOf();
    if (cf) {
      const foot = cf.y - (this.rootHeight || 3);
      this.ctrl.setPosition(new Vector3(cf.x, foot + this.p.StepUp + this.capH / 2, cf.z));
      this.ctrl.setVelocity(Vector3.Zero());
      this.yaw = Math.atan2(-cf.m[5], -cf.m[11]); // facing its LookVector (yaw 0 faces +Z)
    }
    this.vy = 0; this.grounded = true; this.airTime = 0; this.justJumped = 0; this.velocity = Vector3.Zero();
    if (this.jumpHeld && !this.prevJump) this.wantsUp = true;
    this.prevJump = this.jumpHeld;
    const clip = this.anim.clips.sit && !this.seat.stand ? 'sit' : 'idle';
    if (this.anim.current !== clip) this.anim.play(clip, 0.2);
    this.state = this.seat.stand ? 'ride' : 'sit';
    this.anim.update(dt);
    if (this.joints) { const j = this.joints(); if (j.size) { if (this.rig) overlayR15(this.rig, j); else this.anim.overlay(j, this.modelScale); } }
    this.place();
  }

  step(dt, gravity) {
    if (this.seat && !this.dead) return this.stepSeated(dt);
    const H = this.p;
    // What pushed it since the last step (runtime/charforces.js: a script's AssemblyLinearVelocity, impulses, movers).
    const ext = !this.dead && this.external ? this.external() : null;
    // What holds it (runtime/charforces.js links): planes ({ n, d: how far off it now }) and distance ranges ({ anchor,
    // at, min, max }: a rope, a rod, a spring's limits).
    const links = !this.dead && this.links ? this.links() : null;
    // Free (Humanoid.PlatformStand, or EvaluateStateMachine false): the Humanoid moves nothing. No walking, jumping,
    // climbing or swimming; only gravity, the floor and what pushes it (OURS: it slides to a stop on the floor at
    // friction 0.3, and keeps its speed in the air).
    const free = !!H.Free && !this.dead;
    const g = new Vector3(0, -gravity, 0);
    this.justJumped = Math.max(0, (this.justJumped || 0) - dt);
    const v = this.ctrl.getVelocity();
    const foot = this.footY;
    const floor = this.justJumped > 0 ? null : this.probeFloor();
    // On the ground: following the floor down to SnapDown if we were already
    // on it; landing only when falling and the floor is within this step.
    let grounded = false;
    if (floor) {
      const gap = foot - floor.y;
      grounded = this.grounded ? gap <= H.SnapDown : this.vy <= 0 && gap <= Math.max(0.05, -this.vy * dt + 0.05);
    }
    this.lastSupport = floor ? +floor.n.y.toFixed(3) : null;
    this.floorPart = floor && floor.node && floor.node.metadata ? floor.node.metadata.instance : null;
    // The floor carries us at its velocity where we stand (Roblox: a conveyor's
    // AssemblyLinearVelocity, a part moved by physics; a part moved by CFrame or
    // a tween alone has no velocity, so it doesn't). In the air nothing does:
    // the controller steers back toward the input, so platform momentum fades.
    // Walking off a moving floor keeps its motion through the air (as Roblox's
    // newer character controller does; its legacy Humanoid dropped it), so a
    // jump on a moving platform lands back on the platform.
    if (!grounded && this.grounded) this.carried = this.floorVel.clone();
    if (grounded) this.carried = null;
    const fv = this.floorVel = grounded ? this.floorVelocityAt(this.floorPart, this.ctrl.getPosition().x, floor.y, this.ctrl.getPosition().z) : Vector3.Zero();
    // A turning floor turns us with it.
    const spin = grounded && this.floorPart ? (this.floorPart.kin ? this.floorPart.kin.w[1] : this.floorPart.props.AssemblyAngularVelocity.y) : 0;
    if (spin) this.yaw += spin * dt;
    const base = grounded ? fv : this.carried || Vector3.Zero();

    const want = (free ? Vector3.Zero() : this.moveDir.scale(H.WalkSpeed)).addInPlace(new Vector3(base.x, 0, base.z));
    const k = 1 - Math.exp(-(grounded ? H.Accel : H.AirAccel) * dt);
    let horiz = new Vector3(v.x, 0, v.z);
    // The change toward what it wants, capped at what turning round at full speed takes in one easing (as before for
    // walking; a push far past WalkSpeed, a knockback or a launch, fades over a fraction of a second, not a frame. OURS).
    const steer = want.subtract(horiz).scale(free ? 1 : k), cap = free ? (grounded ? 0.3 * gravity * dt : 0) : (grounded ? H.Accel : H.AirAccel) * dt * (2 * Math.max(H.WalkSpeed, 16) + Math.hypot(base.x, base.z));
    if (steer.length() > cap) steer.scaleInPlace(cap / steer.length());
    horiz.addInPlace(steer);
    let outY;
    // Climbing (Roblox: TrussParts, at 70% of WalkSpeed; Humanoid.Climbing's page). OURS where Roblox doesn't say:
    // walking into a truss takes hold of it; on it, input toward it climbs, away from it climbs down (and walks off
    // it at the bottom), none holds still, sideways input is ignored; a fresh jump pushes off it (JumpPower up,
    // WalkSpeed away) and it can't be taken again for 0.3 s; past its top the climb's speed carries the feet over.
    const fresh = this.jumpHeld && !this.prevJump;
    // Swimming (Roblox: in Terrain water, at 87.5% of WalkSpeed; Humanoid.Swimming's page). this.water(x, y, z): how
    // much water a point is in (play.js: the Terrain's). OURS where Roblox doesn't say: swimming while the waist is
    // under water (shallower is wading: walking); input forward swims where the camera looks (this.look(): its look
    // vector; Roblox moves the swimmer along the camera's facing), sideways input level; holding jump swims up; with
    // no input the body floats up at 4 studs/s until its chest is out, and rests there; there a fresh jump leaps out
    // (JumpPower); swimming never lifts the chest out of the water on its own.
    const pos0 = this.ctrl.getPosition(), wet = h => this.water && !this.dead ? this.water(pos0.x, foot + h, pos0.z) : 0;
    // A Humanoid's disabled states (SetStateEnabled) the controller leaves out: no swimming (water is air), climbing or jumping.
    const off = this.disabled || NONE, canJump = !free && !off.has('Jumping');
    const swimming = !free && !off.has('Swimming') && wet(H.Height * 0.5) >= 0.5;
    const climb = this.dead || free || swimming || off.has('Climbing') ? null : this.climbProbe();
    this.climbOff = Math.max(0, (this.climbOff || 0) - dt);
    let climbing = false, toward = 0;
    if (climb) {
      toward = this.moveDir.x * climb.dir.x + this.moveDir.z * climb.dir.z;
      if (this.climbing && fresh && canJump) {
        this.climbing = false; this.climbOff = 0.3; this.justJumped = 0.1; this.jumpAnim = 0.31;
        horiz = new Vector3(-climb.dir.x * H.WalkSpeed, 0, -climb.dir.z * H.WalkSpeed);
        this.vy = H.JumpPower; this.on.jump && this.on.jump();
      } else climbing = this.climbing ? !(grounded && toward < -0.2) : toward > 0.2 && this.climbOff <= 0;
    }
    if (this.climbing && !climbing && climb === null && this.vy > 0) this.climbOver = 0.25; // over the top: keep walking onto it
    this.climbing = climbing;
    if (climbing) {
      // Up or down at 70% of WalkSpeed, held against the truss (its face 0.05 studs off the capsule).
      const sp = 0.7 * H.WalkSpeed, vy = sp * Math.max(-1, Math.min(1, toward / 0.7));
      const pull = Math.max(-5, Math.min(5, (climb.gap - 0.05) * 20));
      horiz = new Vector3(climb.dir.x * pull, 0, climb.dir.z * pull);
      outY = vy; this.vy = vy; grounded = false;
      this.climbDir = climb.dir;
      this.yaw = Math.atan2(climb.dir.x, climb.dir.z);
    } else if (this.climbOver > 0 && this.climbDir) {
      this.climbOver -= dt; // stepping over the top
      horiz = new Vector3(this.climbDir.x * H.WalkSpeed * 0.5, 0, this.climbDir.z * H.WalkSpeed * 0.5);
    }
    if (swimming) {
      const sp = 0.875 * H.WalkSpeed, chestIn = wet(H.Height * 0.75) >= 0.5, kk = 1 - Math.exp(-H.Accel * dt);
      // The input in 3D: its forward part along the camera's look (pitch and all), the rest level. A MoveTo heads for
      // its goal instead: up to it from under the surface (the chest's height), down to it below the feet (OURS).
      let m3 = new Vector3(this.moveDir.x, 0, this.moveDir.z);
      const L = this.seekY === null || this.seekY === undefined ? this.look && this.look() : null;
      if (!L && this.seekY !== null && this.seekY !== undefined && m3.lengthSquared() > 0.01) {
        const dy = this.seekY > foot ? this.seekY - (foot + H.Height * 0.75) : this.seekY - foot;
        if (dy > 0 || this.seekY < foot - 0.5) { const l = Math.hypot(1, dy / 4); m3 = new Vector3(m3.x / l, Math.max(-1, Math.min(1, dy / 4)) / l, m3.z / l); } // (4 studs out: a full turn up or down)
      }
      if (L) {
        const fl = Math.hypot(L[0], L[2]);
        if (fl > 1e-3) { const f = new Vector3(L[0] / fl, 0, L[2] / fl), amt = this.moveDir.x * f.x + this.moveDir.z * f.z, n = Math.hypot(...L); m3 = m3.subtract(f.scale(amt)).add(new Vector3(L[0] / n, L[1] / n, L[2] / n).scale(amt)); }
      }
      horiz = new Vector3(v.x, 0, v.z);
      horiz.addInPlace(new Vector3(m3.x, 0, m3.z).scale(sp).subtract(horiz).scale(kk));
      const moving = m3.lengthSquared() > 0.01;
      if (!chestIn && fresh && canJump) { this.vy = H.JumpPower; this.justJumped = 0.1; this.jumpAnim = 0.31; this.on.jump && this.on.jump(); } // out
      else {
        // Under water, moving: along the look. At the surface only a look more than 30 degrees down dives (OURS: so a
        // camera looking a little down, as it starts, swims along the surface).
        const up = this.jumpHeld && chestIn, along = moving && !this.jumpHeld && (chestIn || m3.y < -0.5);
        const want = up ? sp : this.jumpHeld ? 0 : along ? m3.y * sp : chestIn ? 4 : 0;
        this.vy += (want - this.vy) * (up || along ? kk : 1 - Math.exp(-6 * dt)); // (swimming eases in as walking does; floating gently)
      }
      outY = this.vy; grounded = false;
    }
    this.swimming = swimming;
    if (climbing || swimming) { /* (set above) */ }
    else if (grounded && ((this.forceJump && !free) || (canJump && (this.jumpHeld || this.wantsAutoJump(dt, new Vector3(v.x - fv.x, 0, v.z - fv.z), gravity))))) {
      this.forceJump = false; // (Humanoid:ChangeState(Jumping))
      // Jump: vertical speed is tracked here and the body moves by the step's
      // mean velocity, so the arc is exact: JumpPower²/2g = 6.37 studs.
      grounded = false;
      this.justJumped = 0.1;
      this.carried = new Vector3(fv.x, 0, fv.z); // take the floor's motion into the jump
      this.jumpAnim = 0.31; // Roblox's Animate: the jump animation plays 0.31 s before fall
      this.blockedTime = 0;
      this.on.jump && this.on.jump();
      const vy1 = H.JumpPower - gravity * dt;
      outY = (H.JumpPower + vy1) / 2; this.vy = vy1;
    } else if (grounded) {
      // Hold the feet on the floor: follow its slope under the horizontal
      // velocity (horizontal speed stays WalkSpeed on a ramp) and spring out
      // any height error (a step up or down).
      const n = floor.n;
      const along = -(n.x * (horiz.x - fv.x) + n.z * (horiz.z - fv.z)) / n.y + fv.y; // the slope under our motion relative to the floor, plus the floor's own rise
      const err = floor.y - foot;
      outY = along + err * Math.min(H.Spring, 1 / dt);
      this.vy = along;
    } else {
      const vy0 = this.vy, vy1 = vy0 - gravity * dt;
      outY = (vy0 + vy1) / 2; this.vy = vy1;
    }
    if (ext) ({ horiz, outY, grounded } = this.pushed(ext, horiz, outY, grounded, gravity, dt));
    const out = new Vector3(horiz.x, outY, horiz.z);
    if (links) { // only along a plane; not farther out than a taut rope (or nearer in than a rod's length)
      const vy0 = out.y;
      for (const l of links) {
        if (l.n) { out.subtractInPlace(l.n.scale(Vector3.Dot(out, l.n))); continue; }
        const r = l.at.subtract(l.anchor), dist = r.length(); if (dist < 1e-6) continue;
        const u = r.scale(1 / dist), k = Vector3.Dot(out, u);
        if ((dist >= l.max - 1e-3 && k > 0) || (dist <= l.min + 1e-3 && k < 0)) out.subtractInPlace(u.scale(k));
      }
      if (out.y !== vy0) this.vy = out.y;
    }
    const linkPos0 = links && this.ctrl.getPosition().clone();
    this.ctrl.setVelocity(out);
    const support = this.ctrl.checkSupport(dt, new Vector3(0, -1, 0));
    this.ctrl.integrate(dt, support, g);
    if (links) { // back within them: where the held attachment is after this step's move
      const p = this.ctrl.getPosition().clone(), moved = p.subtract(linkPos0);
      for (const l of links) {
        if (l.n) { p.subtractInPlace(l.n.scale(l.d + Vector3.Dot(moved, l.n))); continue; }
        const r = l.at.add(p.subtract(linkPos0)).subtract(l.anchor), dist = r.length(); if (dist < 1e-6) continue; // (the held attachment, moved with the step and the corrections so far)
        const want = Math.min(l.max, Math.max(l.min, dist));
        if (want !== dist) p.addInPlace(r.scale((want - dist) / dist));
      }
      this.ctrl.setPosition(p);
    }
    this.push(dt);
    this.velocity = this.ctrl.getVelocity().clone(); // a copy: getVelocity returns the controller's own vector
    // A ceiling (or a wall's slope) changed the vertical speed: take the solver's.
    if (!grounded && Math.abs(this.velocity.y - out.y) > 1e-3) this.vy = this.velocity.y;
    this.velocity.y = this.vy;
    if (grounded && !this.grounded && this.airTime > 0) this.on.land && this.on.land(-this.lastAirVy);
    this.lastAirVy = grounded ? 0 : this.vy;
    this.grounded = grounded;
    this.airTime = grounded ? 0 : (this.airTime || 0) + dt;
    if (!grounded) this.blockedTime = 0;
    if (climbing || swimming) this.airTime = 0;
    this.prevJump = this.jumpHeld;

    // Turn toward movement (not while climbing: facing the truss).
    const sp = Math.hypot(this.velocity.x - fv.x, this.velocity.z - fv.z); // over the floor: carried standing still is idle
    if (this.moveDir.lengthSquared() > 0.01 && !climbing && this.p.AutoRotate !== false) { // (swimming turns as walking; Humanoid.AutoRotate false: it doesn't)
      const target = Math.atan2(this.moveDir.x, this.moveDir.z);
      let d = target - this.yaw;
      d = Math.atan2(Math.sin(d), Math.cos(d));
      this.yaw += d * (1 - Math.exp(-H.TurnRate * dt));
    }
    // Turned from outside (an AlignOrientation or BodyGyro on its parts, an angular impulse): about the vertical only,
    // the Humanoid keeping it upright; the turn fades as walking does (OURS).
    if (ext && ext.dyaw) this.yawRate = (this.yawRate || 0) + ext.dyaw;
    if (this.yawRate) {
      this.yaw += this.yawRate * dt;
      if (!free || grounded) this.yawRate *= Math.exp(-(grounded ? H.Accel : H.AirAccel) * dt);
      if (Math.abs(this.yawRate) < 1e-4) this.yawRate = 0;
    }

    // Animation state, with Roblox's Animate timings: jump fades in over 0.1 s
    // and holds 0.31 s, then fall fades in over 0.2 s; idle and walk over 0.2 s.
    // Airborne without a jump only counts after a moment off the ground, so
    // stepping off a ledge edge or a contact flicker on landing doesn't pop.
    this.jumpAnim = Math.max(0, (this.jumpAnim || 0) - dt);
    let state;
    if (this.dead) state = this.anim.clips.die ? 'die' : 'idle';
    else if (this.climbing) state = 'climb';
    else if (this.swimming) state = 'swim';
    else if (!this.grounded && this.jumpAnim > 0) state = 'jump';
    else if (!this.grounded && (this.justJumped > 0 || this.airTime > 0.12 || this.state === 'jump' || this.state === 'fall')) state = 'fall';
    else if (sp > (this.state === 'walk' ? 0.3 : 0.75)) state = 'walk'; // Roblox walks above 0.75; the lower exit stops flicker when pushing into a wall
    else state = 'idle';
    if (state === 'walk') {
      // Walk or run as Roblox's Animate picks them: walk only up to 6.4 studs/s,
      // run only from 12.8, a crossfade between (mashup-research/ROBLOX_DEFAULTS
      // §Animate). We switch at the band's middle, 9.6, with a 10% margin so a
      // speed near it doesn't flip clips every frame, and crossfade over 0.2 s.
      // The rate is ours: each clip at its measured no-slip ground speed (Roblox
      // uses fixed rates for its own clips, which these aren't).
      const cur = this.anim.current === 'sprint' || this.anim.current === 'walk' ? this.anim.current : null;
      const clip = cur === 'sprint' ? (sp < 9.6 * 0.9 ? 'walk' : 'sprint') : cur === 'walk' ? (sp > 9.6 * 1.1 ? 'sprint' : 'walk') : (sp > 9.6 ? 'sprint' : 'walk');
      const natural = clip === 'sprint' ? this.sprintNatural : this.walkNatural;
      // Per-phase rate: these clips' legs mirror each other, so the planted
      // (backward-sweeping) sole moves at a different speed on alternate steps
      // (6 and 13.5 studs/s in walk). One rate for the whole clip made each
      // foot skate ~25% of body speed, alternately forward and back. Instead,
      // advance the clip so the sweeping sole always moves at the body's speed:
      // rate = speed / soleSpeed(phase). Near the swing's ends the sole slows to
      // a stop with both feet up; there the rate is capped (sole speed floored
      // at 40% of the clip's mean). Above 2.2x the clip's natural speed, the
      // legs stop keeping up (feet slide) rather than blur.
      const prof = this.soleSpeed && this.soleSpeed[clip], lay = this.anim.layers.find(l => l.clip === clip);
      const v = Math.min(sp, 2.2 * natural);
      let rate = v / natural;
      if (prof && lay && dt > 0) {
        // Walk the speed table from the current phase until the sole has
        // covered v*dt (the sole speed changes abruptly between keyframes, so
        // one rate per frame overshoots), and play at whatever rate gets there.
        const { u, dt: h } = prof, n = u.length, floor = 0.4 * natural;
        // Position as an integer sample and a fraction of it (no float drift at boundaries).
        let need = v * dt, i = Math.floor(lay.time / h), frac = lay.time / h - i, adv = 0;
        for (let guard = 0; need > 1e-9 && guard < 4 * n; guard++) {
          const speed = Math.max(u[((i % n) + n) % n], floor), left = (1 - frac) * h;
          if (need >= left * speed) { adv += left; need -= left * speed; i++; frac = 0; }
          else { adv += need / speed; need = 0; }
        }
        rate = adv / dt;
      }
      if (this.anim.current !== clip) this.anim.play(clip, 0.2, rate);
      else this.anim.layers.find(l => l.clip === clip).speed = rate;
    } else if (state === 'swim') {
      // Animate's swim: the swim clip at speed / 10 when moving faster than 1 stud/s, else swimidle; faded in over
      // 0.4 s. Bodies without them: walk and idle (OURS).
      const speed = Math.hypot(this.velocity.x, this.vy, this.velocity.z), moving = speed > 1;
      const clip = moving ? (this.anim.clips.swim ? 'swim' : 'walk') : (this.anim.clips.swimidle ? 'swimidle' : 'idle');
      const rate = moving ? (clip === 'swim' ? speed / 10 : speed / (this.walkNatural || 10)) : 1;
      if (this.anim.current !== clip) this.anim.play(clip, 0.4, rate);
      else this.anim.layers.find(l => l.clip === clip).speed = rate;
    } else if (state === 'climb') {
      // Animate's climb: faded in over 0.1 s, played at speed / 5 (held still: paused). A body without a climb clip
      // (the blocky one) climbs with its walk at its natural rate for the speed (OURS).
      const clip = this.anim.clips.climb ? 'climb' : 'walk', rate = Math.abs(this.vy) / (clip === 'climb' ? 5 : this.walkNatural || 5);
      if (this.anim.current !== clip) this.anim.play(clip, 0.1, rate);
      else this.anim.layers.find(l => l.clip === clip).speed = rate;
    } else if (this.anim.current !== state) {
      this.anim.play(state, state === 'jump' ? 0.1 : 0.2);
    }
    this.state = state;
    // A footstep when the leading walk/run layer passes a sole contact.
    const lead = this.anim.layers.filter(l => this.contacts[l.clip]).sort((a, b) => b.weight - a.weight)[0];
    const before = lead ? lead.time : 0;
    this.anim.update(dt);
    if (this.joints) { const j = this.joints(); if (j.size) { if (this.rig) overlayR15(this.rig, j); else this.anim.overlay(j, this.modelScale); } } // scripts' AnimationTracks
    if (lead && lead.weight > 0.5 && state === 'walk' && this.grounded) {
      const len = this.anim.duration(lead.clip), after = lead.time;
      const crossed = c => (after >= before ? c > before && c <= after : c > before || c <= after);
      if (this.contacts[lead.clip].some(crossed)) this.on.step && this.on.step();
    }
    this.place();
  }

  // Velocity from outside the controller (runtime/charforces.js) on top of what it chose this step: a script's
  // AssemblyLinearVelocity (set, replacing it), impulses and forces (dv). On the floor an upward change lifts it off
  // only past what gravity takes in the step: a push smaller than its weight leaves it standing (the floor takes it,
  // and any push down).
  pushed({ set, dv }, horiz, outY, grounded, gravity, dt) {
    horiz = set ? new Vector3(set.x + dv.x, 0, set.z + dv.z) : horiz.add(new Vector3(dv.x, 0, dv.z));
    if (grounded) {
      const up = (set ? set.y - this.vy : 0) + dv.y; // (over the floor's own motion)
      if (up - gravity * dt > 0.05) { grounded = false; const v0 = this.vy + up; outY = v0 - gravity * dt / 2; this.vy = v0 - gravity * dt; }
    } else if (set) { const v0 = set.y + dv.y; outY = v0 - gravity * dt / 2; this.vy = v0 - gravity * dt; }
    else { outY += dv.y; this.vy += dv.y; }
    return { horiz, outY, grounded };
  }

  place() {
    const p = this.ctrl.getPosition();
    let foot = this.footY;
    // The die pose dips below the soles (the body lies with its back below
    // the feet' level): lift the body so its lowest point rests on the floor.
    if (this.dead && this.deadBox) foot += this.deadLift();
    this.holder.position.set(p.x, foot, p.z);
    this.holder.rotationQuaternion = Quaternion.RotationAxis(UP, this.yaw);
  }

  // Hidden (e.g. before spawning) and faded (the camera's closeness, 0-1) combine.
  setVisible(v) { if (v !== this.visible) { this.visible = v; this.applyVisibility(); } }
  setFade(a) { if (a !== this.fade) { this.fade = a; this.applyVisibility(); } }
  applyVisibility() {
    const a = this.fade || 0;
    this.meshes.forEach(m => { m.isVisible = this.visible && a < 0.999; m.visibility = 1 - a; });
  }
  faceYaw(yaw) { this.yaw = yaw; }

  get footPosition() { return this.holder.position; }
}
