// The character's body in the DataModel: Roblox's R6 parts (Head, Torso, Left/Right Arm, Left/Right
// Leg, beside the HumanoidRootPart) joined by its Motor6Ds (RootJoint in HumanoidRootPart; Neck,
// Left/Right Shoulder, Left/Right Hip in Torso), with R6's standard sizes, C0 and C1. Scripts see
// and read them as in Roblox (character.Head, Torso.Neck, ...).
// The drawn rig (runtime/character.js) leads: each frame every part is placed where its node is
// (a fixed node-to-part frame, taken from the rest pose), and each joint's Transform is what places
// it (C0:Inverse() * Part0:Inverse() * Part1 * C1), as an Animator would have written it. A script's
// C0 or C1 differing from the standard one turns or moves the drawn node by that difference (the
// common Neck.C0 head-turn), and the parts follow it. UNSURE: a script setting Transform itself is
// overwritten the next frame (Roblox runs Animators before Stepped; here the rig poses itself in
// the controller step, after Stepped).
import { Vector3, Quaternion, Matrix } from '@babylonjs/core/Maths/math.js';
import { CF } from '../cframe.js';
import { V3, C3 } from '../datamodel.js';
import { offsetToNode, nodeToOffset, R6 } from '../animation.js';
import { R15_JOINTS } from './bodygen.js';
import { IKSolver } from './ik.js';

const R = (x, y, z, ...m) => new CF([x, y, z, ...m]);
// A joint's C0 turned by its Motor CurrentAngle about Z (as web/assembly.js places Part1: C0 * Z(angle) * Transform *
// C1:Inverse()): a script's SetDesiredAngle (the classic Animate script's) swings the drawn limb (DataModel.stepMotors).
const withAngle = P => P.CurrentAngle ? P.C0.mul(CF.fromOrientation(0, 0, 0, 0, 0, P.CurrentAngle * 180 / Math.PI)) : P.C0;
// R6's parts and joints (Roblox's default R6 character).
export const R6_PARTS = [
  ['Head', [2, 1, 1], [0, 1.5, 0]], ['Torso', [2, 2, 1], [0, 0, 0]],
  ['Left Arm', [1, 2, 1], [-1.5, 0, 0]], ['Right Arm', [1, 2, 1], [1.5, 0, 0]],
  ['Left Leg', [1, 2, 1], [-0.5, -2, 0]], ['Right Leg', [1, 2, 1], [0.5, -2, 0]],
];
export const R6_JOINTS = [
  // name, in, Part0, Part1, C0, C1
  ['RootJoint', 'HumanoidRootPart', 'HumanoidRootPart', 'Torso', R(0, 0, 0, -1, 0, 0, 0, 0, 1, 0, 1, 0), R(0, 0, 0, -1, 0, 0, 0, 0, 1, 0, 1, 0)],
  ['Neck', 'Torso', 'Torso', 'Head', R(0, 1, 0, -1, 0, 0, 0, 0, 1, 0, 1, 0), R(0, -0.5, 0, -1, 0, 0, 0, 0, 1, 0, 1, 0)],
  ['Left Shoulder', 'Torso', 'Torso', 'Left Arm', R(-1, 0.5, 0, 0, 0, -1, 0, 1, 0, 1, 0, 0), R(0.5, 0.5, 0, 0, 0, -1, 0, 1, 0, 1, 0, 0)],
  ['Right Shoulder', 'Torso', 'Torso', 'Right Arm', R(1, 0.5, 0, 0, 0, 1, 0, 1, 0, -1, 0, 0), R(-0.5, 0.5, 0, 0, 0, 1, 0, 1, 0, -1, 0, 0)],
  ['Left Hip', 'Torso', 'Torso', 'Left Leg', R(-1, -1, 0, 0, 0, -1, 0, 1, 0, 1, 0, 0), R(-0.5, 1, 0, 0, 0, -1, 0, 1, 0, 1, 0, 0)],
  ['Right Hip', 'Torso', 'Torso', 'Right Leg', R(1, -1, 0, 0, 0, 1, 0, 1, 0, -1, 0, 0), R(0.5, 1, 0, 0, 0, 1, 0, 1, 0, -1, 0, 0)],
];

// The attachments accessories match by name (Humanoid:AddAccessory), in each part's own frame. R6: Roblox's default R6
// character's, from memory (UNSURE). R15: the same names on R15's parts, placed on the drawn body's part sizes (OURS: its
// parts aren't Roblox's meshes). Grip attachments are left to runtime/tools.js on R15 (its hand's grip is its own).
const R6_ATTACHMENTS = {
  HumanoidRootPart: { RootAttachment: [0, 0, 0] },
  Head: { HairAttachment: [0, 0.6, 0], HatAttachment: [0, 0.6, 0], FaceFrontAttachment: [0, 0, -0.6], FaceCenterAttachment: [0, 0, 0] },
  Torso: { NeckAttachment: [0, 1, 0], BodyFrontAttachment: [0, 0, -0.5], BodyBackAttachment: [0, 0, 0.5], LeftCollarAttachment: [-1, 1, 0], RightCollarAttachment: [1, 1, 0], WaistFrontAttachment: [0, -1, -0.5], WaistCenterAttachment: [0, -1, 0], WaistBackAttachment: [0, -1, 0.5] },
  'Left Arm': { LeftShoulderAttachment: [0, 1, 0], LeftGripAttachment: [0, -1, 0] }, 'Right Arm': { RightShoulderAttachment: [0, 1, 0], RightGripAttachment: [0, -1, 0] },
  'Left Leg': { LeftFootAttachment: [0, -1, 0] }, 'Right Leg': { RightFootAttachment: [0, -1, 0] },
};
function r15Attachments(size) { // size: part name -> [x, y, z] in studs
  const out = { HumanoidRootPart: { RootAttachment: [0, 0, 0] } }, S = n => size[n] || [1, 1, 1];
  const H = S('Head'), U = S('UpperTorso'), L = S('LowerTorso');
  out.Head = { HairAttachment: [0, H[1] / 2, 0], HatAttachment: [0, H[1] / 2, 0], FaceFrontAttachment: [0, 0, -H[2] / 2], FaceCenterAttachment: [0, 0, 0] };
  out.UpperTorso = { NeckAttachment: [0, U[1] / 2, 0], BodyFrontAttachment: [0, 0, -U[2] / 2], BodyBackAttachment: [0, 0, U[2] / 2], LeftCollarAttachment: [-U[0] / 2, U[1] / 2, 0], RightCollarAttachment: [U[0] / 2, U[1] / 2, 0] };
  out.LowerTorso = { WaistFrontAttachment: [0, 0, -L[2] / 2], WaistCenterAttachment: [0, 0, 0], WaistBackAttachment: [0, 0, L[2] / 2] };
  for (const s of ['Left', 'Right']) { out[s + 'UpperArm'] = { [s + 'ShoulderAttachment']: [0, S(s + 'UpperArm')[1] / 2, 0] }; out[s + 'Foot'] = { [s + 'FootAttachment']: [0, -S(s + 'Foot')[1] / 2, 0] }; }
  return out;
}

// A node's world frame without its scale (the model is scaled to studs), as a CFrame.
function nodeCF(n) {
  const m = n.computeWorldMatrix(true), s = new Vector3(), q = new Quaternion(), p = new Vector3();
  m.decompose(s, q, p);
  return CF.fromQuat(p.x, p.y, p.z, q.x, q.y, q.z, q.w);
}

export class CharacterBody {
  /** dm; the drawn character (runtime/character.js); the character Model and its HumanoidRootPart. */
  constructor(dm, char, model, root) {
    Object.assign(this, { dm, char, model, root });
    this.ik = new IKSolver(dm); // the character's IKControls (runtime/ik.js)
    if (char.rig) return this.r15();
    const byName = {};
    for (const [name, size, at] of R6_PARTS) {
      const p = dm.create('Part');
      Object.assign(p.props, { Name: name, Size: new V3(...size), CanCollide: name === 'Head' || name === 'Torso', CFrame: root.props.CFrame.mul(new CF([...at, 1, 0, 0, 0, 1, 0, 0, 0, 1])) });
      p.isCharacter = true; // drawn and moved by the rig, not the World
      dm.setParent(p, model);
      byName[name] = p;
    }
    byName.HumanoidRootPart = root;
    this.parts = byName;
    this.joints = R6_JOINTS.map(([name, holder, a, b, C0, C1]) => {
      const j = dm.create('Motor6D');
      Object.assign(j.props, { Name: name, C0, C1 });
      dm.set(j, 'Part0', byName[a]); dm.set(j, 'Part1', byName[b]);
      dm.setParent(j, byName[holder]);
      return { j, C0, C1, part0: byName[a], part1: byName[b], node: char.anim.byName(R6[b]) };
    });
    this.attachments(R6_ATTACHMENTS);
    this.mapping();
  }
  // Each part's named attachments (made once, placed again when the body changes size).
  attachments(table) {
    const { dm } = this;
    this.atts = this.atts || new Map();
    for (const [part, list] of Object.entries(table)) {
      const p = this.parts[part]; if (!p) continue;
      for (const [name, at] of Object.entries(list)) {
        const cf = new CF([...at, 1, 0, 0, 0, 1, 0, 0, 0, 1]);
        let a = this.atts.get(part + '/' + name);
        if (!a) { a = dm.create('Attachment'); a.props.Name = name; dm.set(a, 'CFrame', cf); dm.setParent(a, p); this.atts.set(part + '/' + name, a); }
        else if (!a.props.CFrame.equals(cf)) dm.set(a, 'CFrame', cf);
      }
    }
  }
  r15Sizes() { const out = {}; for (const [n, p] of Object.entries(this.parts)) out[n] = [p.props.Size.x, p.props.Size.y, p.props.Size.z]; return out; }

  // Node to part frames, from the rest pose with the character at the origin facing as the HRP's
  // CFrame says it does: part = node * map.
  mapping() {
    const ch = this.char, saved = ch.anim.nodes.map(n => [n, n.position.clone(), n.rotationQuaternion.clone(), n.scaling.clone()]);
    const hp = ch.holder.position.clone(), hq = ch.holder.rotationQuaternion ? ch.holder.rotationQuaternion.clone() : null;
    for (const n of ch.anim.nodes) { const r = ch.anim.rest.get(n); n.position.copyFrom(r.p); n.rotationQuaternion.copyFrom(r.q); n.scaling.copyFrom(r.s); }
    ch.holder.position.set(0, 0, 0); ch.holder.rotationQuaternion = Quaternion.Identity();
    // The HRP at rest: its height above the feet (R6: 3; R15: the body's own root), facing +Z (yaw 0,
    // as players.syncRoot writes it); each part from it as its rig places it.
    const hrp = CF.fromOrientation(0, ch.rootHeight || 3, 0, 0, -180, 0), restOf = {};
    if (this.isR15) { restOf.HumanoidRootPart = hrp; for (const J of this.joints) restOf[J.part1.props.Name] = restOf[J.part0.props.Name].mul(J.C0).mul(J.C1.inverse()); }
    else for (const [name, , at] of R6_PARTS) restOf[name] = hrp.mul(new CF([...at, 1, 0, 0, 0, 1, 0, 0, 0, 1]));
    this.map = new Map();
    for (const J of this.joints) if (J.node) this.map.set(J.part1, nodeCF(J.node).inverse().mul(restOf[J.part1.props.Name]));
    for (const [n, p, q, s] of saved) { n.position.copyFrom(p); n.rotationQuaternion.copyFrom(q); n.scaling.copyFrom(s); }
    ch.holder.position.copyFrom(hp); if (hq) ch.holder.rotationQuaternion = hq;
  }

  // R15 (an R15 body: runtime/r15clips.js): R15's 15 parts, each its own drawn node (the part is where
  // the node is), its Motor6D in the part (R15 keeps a joint in its Part1), named and joined as
  // R15_JOINTS, with the body's C0 and C1, all at the size the model is drawn (its modelScale).
  r15() {
    const { dm, char, model, root } = this, k = char.modelScale, sc = c => new CF([c.x * k, c.y * k, c.z * k, ...c.m.slice(3)]);
    this.isR15 = true;
    const byName = { HumanoidRootPart: root };
    for (const [name, part] of char.rig) {
      if (name === 'HumanoidRootPart') { root.props.Size = new V3(...part.size.map(v => v * k)); continue; } // scaled with the body, as Roblox's
      const p = dm.create('Part');
      Object.assign(p.props, { Name: name, Size: new V3(...part.size.map(v => v * k)), CanCollide: false, CFrame: root.props.CFrame });
      p.isCharacter = true;
      dm.setParent(p, model);
      byName[name] = p;
    }
    this.parts = byName;
    this.joints = R15_JOINTS.filter(([, a, b]) => byName[a] && byName[b] && char.rig.get(b)).map(([name, a, b]) => {
      const part = char.rig.get(b), C0 = sc(part.c0), C1 = sc(part.c1), j = dm.create('Motor6D');
      Object.assign(j.props, { Name: name, C0, C1 });
      dm.set(j, 'Part0', byName[a]); dm.set(j, 'Part1', byName[b]);
      dm.setParent(j, byName[b]);
      return { j, C0, C1, part0: byName[a], part1: byName[b], node: part.node, rigPart: part };
    });
    this.attachments(r15Attachments(this.r15Sizes()));
    this.mapping(); // node to part frames at rest (the glTF's handedness and turn taken out)
    // A generated body's colours as Roblox keeps a character's: a BodyColors in the model (changing it
    // recolours the body: runtime/players.js).
    if (char.colors) {
      const bc = dm.create('BodyColors');
      for (const [g, c] of Object.entries(char.colors)) bc.props[g + 'Color3'] = new C3(...c);
      dm.setParent(bc, model);
      this.bodyColors = bc;
    }
  }

  /** The drawn body was replaced (Character.setBody: a new shape or scale): the same R15 parts and
   *  Motor6Ds take its sizes, C0 and C1 (as Roblox rescales a character in place), and follow its nodes. */
  reshape() {
    if (!this.isR15) return;
    const { dm, char } = this, k = char.modelScale, sc = c => new CF([c.x * k, c.y * k, c.z * k, ...c.m.slice(3)]);
    for (const [name, part] of char.rig) if (this.parts[name]) dm.set(this.parts[name], 'Size', new V3(...part.size.map(v => v * k)));
    this.attachments(r15Attachments(this.r15Sizes()));
    for (const J of this.joints) {
      const part = char.rig.get(J.part1.props.Name);
      Object.assign(J, { C0: sc(part.c0), C1: sc(part.c1), node: part.node, rigPart: part });
      dm.set(J.j, 'C0', J.C0); dm.set(J.j, 'C1', J.C1);
    }
    this.mapping();
  }

  /** Each frame, after the rig is posed and the HRP placed: scripts' C0/C1 onto the rig, then the
   *  parts where the rig is and the joints' Transforms. */
  update(dt = 0) {
    if (this.isR15) this.scriptJointsR15(); else this.scriptJointsR6();
    this.writeParts();
    if (this.ik.solve(this, dt)) this.writeParts(); // IKControls turned nodes: the parts and Transforms again
  }
  scriptJointsR6() {
    const ch = this.char, k = 1 / ch.modelScale;
    // A script's C0 or C1: the difference from R6's, as an offset at the joint (Part1 = Part0 * C0 *
    // D * T * E:Inverse() * C1:Inverse()), drawn on the node.
    for (const J of this.joints) {
      const P = J.j.props;
      if (!J.node || (P.C0.equals(J.C0) && P.C1.equals(J.C1) && !P.CurrentAngle)) continue;
      const D = J.C0.inverse().mul(withAngle(P)), E = J.C1.inverse().mul(P.C1);
      const r = ch.anim.rest.get(J.node), n = J.node;
      const rel = r.q.conjugate().multiply(n.rotationQuaternion), dp = n.position.subtract(r.p).scale(ch.modelScale);
      const T = nodeToOffset([dp.x, dp.y, dp.z], [rel.x, rel.y, rel.z, rel.w]);
      const o = offsetToNode(D.mul(T).mul(E.inverse()));
      n.rotationQuaternion.copyFrom(r.q.multiply(new Quaternion(...o.q)));
      n.position.copyFrom(r.p.add(new Vector3(o.p[0], o.p[1], o.p[2]).scale(k)));
    }
  }
  // The parts where their nodes are (written as physics writes: no Changed), then the Transforms.
  writeParts() {
    const write = (p, cf) => {
      const [ox, oy, oz] = cf.toOrientation();
      Object.assign(p.props, { CFrame: cf, Position: new V3(cf.x, cf.y, cf.z), Orientation: new V3(Math.fround(ox), Math.fround(oy), Math.fround(oz)) });
      this.dm.notify(p, 'CFrame');
    };
    for (const J of this.joints) if (J.node) write(J.part1, nodeCF(J.node).mul(this.map.get(J.part1)));
    for (const J of this.joints) { const P = J.j.props; P.Transform = withAngle(P).inverse().mul(J.part0.props.CFrame.inverse()).mul(J.part1.props.CFrame).mul(P.C1); } // (the Motor's CurrentAngle is its own, not the Transform's)
  }

  // R15: a script's C0 or C1 (differing from the body's) places the drawn node by them: its local
  // frame C0 * T * C1:Inverse() (model units), T the pose the clip gave it.
  scriptJointsR15() {
    const ch = this.char, k = ch.modelScale, un = c => new CF([c.x / k, c.y / k, c.z / k, ...c.m.slice(3)]);
    for (const J of this.joints) {
      const P = J.j.props;
      if (P.C0.equals(J.C0) && P.C1.equals(J.C1) && !P.CurrentAngle) continue;
      const n = J.node, local = CF.fromQuat(n.position.x, n.position.y, n.position.z, n.rotationQuaternion.x, n.rotationQuaternion.y, n.rotationQuaternion.z, n.rotationQuaternion.w);
      const T = J.rigPart.c0.inverse().mul(local).mul(J.rigPart.c1);
      const now = un(withAngle(P)).mul(T).mul(un(P.C1).inverse()), [x, y, z, w] = now.toQuat();
      n.position.set(now.x, now.y, now.z); n.rotationQuaternion.set(x, y, z, w);
    }
  }
}
