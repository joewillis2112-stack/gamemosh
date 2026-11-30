// Parts joined to characters: worn accessories (Roblox: Accessory, Humanoid:AddAccessory; web/datamodel.js
// attachAccessory) and any other part a joint puts in a character's assembly (a script's Weld from a hand to a shield).
// - A character's assembly is moved by its controller and rig, never by physics (runtime/world.js compound() leaves it
//   alone). Every other part in it has no physics body (World: inst.held) and is placed every frame after the
//   characters move, from the part it hangs off through their joint (Part1 = Part0 * C0 * C1:Inverse(), assembly.js),
//   so a script's C0 or C1 moves it. Tools in a hand are runtime/tools.js's (it places them itself).
// - An Accessory (any Accoutrement) parented into a character another way than AddAccessory (a script, a place's
//   character) is attached on the next look by the same attachment match (OURS, UNSURE: Roblox attaches such an
//   accessory too, as far as I remember; the reference only documents AddAccessory). With no match it stays loose.
// - A part that leaves the character's assembly (its joint destroyed or disabled, the part moved out of the Workspace)
//   gets its body back where it is.
import { isA, attachAccessory } from '../datamodel.js';

export class Accessories {
  constructor(dm, world) {
    Object.assign(this, { dm, world });
    this.joined = new Set(); // parts this places (held: no body)
    dm.watch((inst, key) => { if (key === 'Parent' || key === 'Name') this.dirty = true; });
    this.dirty = true;
  }
  isCharacter(m) { return !!m && m.isCharacter && m.ClassName === 'Model' && m.children.some(c => c.ClassName === 'Humanoid'); }
  characters() {
    const out = [];
    const walk = i => { for (const c of i.children) { if (this.isCharacter(c)) out.push(c); else if (c.ClassName === 'Model' || c.ClassName === 'Folder') walk(c); } };
    walk(this.dm.workspace);
    return out;
  }
  setHeld(p, on) {
    if (!!p.held === on) return;
    p.held = on;
    const e = this.world.parts.get(p);
    if (e) this.world.body(p, e); // (joined: its body goes; let go: it gets one again)
  }
  // Accessories in a character with no weld holding their Handle: attached (AddAccessory's attachment match).
  scan() {
    this.dirty = false;
    for (const m of this.characters()) for (const acc of m.children) {
      if (!isA(acc.ClassName, 'Accoutrement')) continue;
      const W = acc.worn, w = W && W.weld;
      if (w && !w.destroyed && w.parent === W.handle) continue;
      attachAccessory(this.dm, m, acc);
    }
  }
  /** Each frame, after the characters (and their held tools) have moved. */
  update() {
    if (this.dirty) this.scan();
    const A = this.dm.assemblies, now = new Set();
    A.flush();
    A.moved = true; // (placements written as the assembly writes them: they don't make the graph stale)
    try {
      for (const m of this.characters()) {
        const root = m.children.find(c => c.props.Name === 'HumanoidRootPart' && isA(c.ClassName, 'BasePart'));
        const a = root && A.of.get(root);
        if (!a || a.parts.length < 2) continue;
        for (const [p, [from, j]] of a.edges) { // (in order from the root: a part's parent is placed before it)
          if (p.isCharacter || (p.held && !this.joined.has(p))) continue; // (the rig's parts; a tool's, which tools.js places)
          now.add(p);
          const r = A.rel(j);
          A.write(p, j.props.Part0 === from ? from.props.CFrame.mul(r) : from.props.CFrame.mul(r.inverse()));
        }
      }
    } finally { A.moved = null; }
    for (const p of now) if (!this.joined.has(p)) { this.joined.add(p); this.setHeld(p, true); }
    for (const p of [...this.joined]) if (!now.has(p)) { this.joined.delete(p); if (!p.destroyed) this.setHeld(p, false); }
  }
}
