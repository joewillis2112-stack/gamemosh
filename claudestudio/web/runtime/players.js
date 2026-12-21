// Players, characters and humanoids, the way Roblox scripts expect them:
// the place's scripts run, then a Player joins (PlayerAdded), then its
// character spawns as a Model in Workspace with a Humanoid and a
// HumanoidRootPart (CharacterAdded). Every frame the root part follows the
// controller, Touched/TouchEnded fire for parts the body overlaps, and the
// Humanoid's properties drive the controller. Health 0 fires Died, plays the
// death clip, and the player respawns after Players.RespawnTime.
import { Vector3 } from '@babylonjs/core/Maths/math.js';
import { V3, CF, Instance, keepDescription, endWalk, partMass, BODY_SCALES, isA, ownBody, footDepth, enumItem as enumItemOf } from '../datamodel.js';
import { HumanoidEvents } from './humevents.js';
import { CharacterBody } from './charbody.js';
import { CharacterAssembly } from './charforces.js';

const DEG = Math.PI / 180;

export class Players {
  constructor(dm, world, character, gravity) {
    this.dm = dm;
    this.world = world;
    this.char = character; // one visual + controller, reused across respawns
    this.gravity = gravity;
    this.service = dm.service('Players');
    this.events = new HumanoidEvents(dm, world); // the Humanoid's movement events and touches (runtime/humevents.js)
    this.others = () => []; // other characters it can touch ([{ root, char }]: the page's NPCs)
    this.respawnAt = null;
    this.time = 0;
    dm.hooks.loadCharacter = player => this.spawn(player);
    dm.hooks.sit = (seat, hum) => { if (hum === this.humanoid && !this.dead && !seat.props.Occupant && this.world.inWorkspace(seat)) { if (this.seated) this.unseat(false); this.seatOn(seat); } };
    this.cooldown = new Map(); // seat -> when this character may sit on it again
    this.seated = null; // { seat, weld }
    this.driveInput = [0, 0]; // (play.js: the movement input, right and forward)
    dm.watch((inst, key) => this.changed(inst, key));
    // A SpawnLocation with AllowTeamChangeOnTouch (and Enabled) puts the player who touches it on its team.
    dm.onEvent((inst, ev, args) => {
      if (ev !== 'Touched' || !this.player) return;
      if (inst.ClassName === 'FlagStand' || (inst.props.Name === 'Handle' && inst.parent && isA(inst.parent.ClassName, 'Flag'))) return this.flagTouch(inst, args[0]);
      if (inst.ClassName !== 'SpawnLocation' || args[0] !== this.root) return;
      const S = inst.props; if (!S.AllowTeamChangeOnTouch || S.Enabled === false) return;
      this.dm.set(this.player, 'TeamColor', S.TeamColor); this.dm.set(this.player, 'Neutral', S.Neutral);
    });
  }

  // The local player joins (after the place's scripts, so PlayerAdded handlers see it).
  join(name = 'Player1') {
    const p = new Instance(this.dm, 'Player'); // not creatable from scripts
    p.props.Name = name; p.props.DisplayName = name;
    // StarterPlayer's camera settings, taken on joining (classes/StarterPlayer.yaml).
    const SP = this.dm.service('StarterPlayer').props;
    Object.assign(p.props, { CameraMaxZoomDistance: SP.CameraMaxZoomDistance, CameraMinZoomDistance: SP.CameraMinZoomDistance, CameraMode: SP.CameraMode, DevEnableMouseLock: SP.EnableMouseLockOption,
      DevCameraOcclusionMode: SP.DevCameraOcclusionMode, DevComputerCameraMode: SP.DevComputerCameraMovementMode, DevComputerMovementMode: SP.DevComputerMovementMode,
      DevTouchCameraMode: SP.DevTouchCameraMovementMode, DevTouchMovementMode: SP.DevTouchMovementMode, HealthDisplayDistance: SP.HealthDisplayDistance, NameDisplayDistance: SP.NameDisplayDistance,
      AutoJumpEnabled: SP.AutoJumpEnabled, CanLoadCharacterAppearance: SP.LoadCharacterAppearance });
    this.player = p;
    // Its containers: PlayerScripts gets StarterPlayerScripts once, on joining.
    for (const c of ['Backpack', 'PlayerGui', 'PlayerScripts', 'StarterGear']) {
      const i = new Instance(this.dm, c);
      if (c === 'PlayerGui') i.props.ScreenOrientation = this.dm.service('StarterGui').props.ScreenOrientation; // (StarterGui's, as Roblox starts it)
      this.dm.setParent(i, p);
    }
    p.props.LocaleId = this.dm.service('LocalizationService').props.RobloxLocaleId; // (the browser's)
    p.props.CharacterAppearanceId = p.props.UserId; // ("By default, this property is the UserId")
    this.copyInto(this.dm.service('StarterPlayer').children.find(c => c.ClassName === 'StarterPlayerScripts'), p.children.find(c => c.ClassName === 'PlayerScripts'));
    this.dm.setParent(p, this.service);
    this.service.props.LocalPlayer = p;
    this.dm.autoAssignTeam(p); // (OURS: before PlayerAdded, so its handlers see the team)
    this.dm.fire(this.service, 'PlayerAdded', [p]);
    // The character loads a frame later, as in Roblox, so PlayerAdded handlers
    // have run (and connected CharacterAdded) before it arrives.
    this.pendingSpawn = this.service.props.CharacterAutoLoads;
    this.char.setVisible(false);
    return p;
  }

  spawnPoint(player) {
    const loc = player.props.RespawnLocation;
    const valid = s => s && !s.destroyed && s.ClassName === 'SpawnLocation' && this.world.inWorkspace(s);
    // May this player spawn there (SpawnLocation's rules): Enabled, and Neutral or its TeamColor the player's.
    const me = player.props, mine = s => s.props.Enabled !== false && (s.props.Neutral !== false || (!me.Neutral && s.props.TeamColor && me.TeamColor && s.props.TeamColor.number === me.TeamColor.number));
    let s = valid(loc) && mine(loc) ? loc : null;
    // Roblox picks at random among several; OURS: the first found, so a place spawns the same way every run.
    if (!s) { const all = []; const walk = i => i.children.forEach(c => { if (c.ClassName === 'SpawnLocation' && mine(c)) all.push(c); walk(c); }); walk(this.dm.workspace); s = all[0] || null; }
    if (!s) return { foot: new Vector3(0, 0, 0), yaw: 0 };
    const P = s.props.Position, S = s.props.Size;
    // Roblox faces -Z at Orientation 0; the character's yaw 0 faces +Z.
    return { foot: new Vector3(P.x, P.y + S.y / 2, P.z), yaw: (s.props.Orientation.y || 0) * DEG + Math.PI, at: s };
  }

  get hasCharacter() { return !!this.humanoid && !this.removed; }

  // The body leaves (respawn, removal): parts it touched get TouchEnded.
  endTouches() { this.events.endTouches(this.root); }

  spawn(player) {
    this.beforeSpawn && this.beforeSpawn(); // (the page puts the body back as the place gives it)
    this.endTouches();
    this.removed = false;
    this.neck = null; // (the old body going isn't a broken neck)
    const old = player.props.Character;
    if (old && !old.destroyed) { this.dm.fire(player, 'CharacterRemoving', [old]); this.dm.destroy(old); }
    // StarterPlayer's StarterCharacter (a Model with a Humanoid, a HumanoidRootPart and a body of its own parts): a copy
    // of it is the character, drawn as its parts (datamodel.js ownBody), its root carried by the capsule and its parts
    // hanging off the root through their joints (runtime/accessories.js); else the generated or blocky body.
    const starter = this.dm.service('StarterPlayer').children.find(c => c.ClassName === 'Model' && c.props.Name === 'StarterCharacter');
    const custom = starter && starter.children.some(c => c.ClassName === 'Humanoid') && starter.children.some(c => c.props.Name === 'HumanoidRootPart' && isA(c.ClassName, 'BasePart')) && ownBody(starter) ? this.dm.clone(starter) : null;
    this.custom = !!custom;
    const model = custom || this.dm.create('Model');
    model.props.Name = player.props.Name;
    model.isCharacter = true; // World leaves it alone: the controller moves it
    const hum = custom ? custom.children.find(c => c.ClassName === 'Humanoid') : this.dm.create('Humanoid');
    // StarterPlayer's character settings (OURS: before a place's HumanoidDescription changes them; a StarterCharacter's
    // Humanoid takes them too, as Roblox's does).
    const SP = this.dm.service('StarterPlayer').props;
    Object.assign(hum.props, { WalkSpeed: SP.CharacterWalkSpeed, JumpPower: SP.CharacterJumpPower, JumpHeight: SP.CharacterJumpHeight, UseJumpPower: SP.CharacterUseJumpPower,
      MaxSlopeAngle: SP.CharacterMaxSlopeAngle, BreakJointsOnDeath: SP.ClassicDeath === false ? false : SP.CharacterBreakJointsOnDeath, /* (ClassicDeath off: "characters spawn with BreakJointsOnDeath = false") */ AutoJumpEnabled: SP.AutoJumpEnabled, HealthDisplayDistance: SP.HealthDisplayDistance, NameDisplayDistance: SP.NameDisplayDistance });
    let root;
    if (custom) {
      root = custom.children.find(c => c.props.Name === 'HumanoidRootPart' && isA(c.ClassName, 'BasePart'));
      if (!hum.children.some(c => c.ClassName === 'Animator')) this.dm.setParent(this.dm.create('Animator'), hum);
      if (!model.props.PrimaryPart) model.props.PrimaryPart = root;
    } else {
      root = this.dm.create('Part');
      root.props.Name = 'HumanoidRootPart';
      root.props.Size = new V3(2, 2, 1);
      root.props.Transparency = 1;
      root.props.CanCollide = false;
      this.dm.setParent(hum, model);
      this.dm.setParent(this.dm.create('Animator'), hum); // as Roblox gives every character's Humanoid
      this.dm.setParent(root, model);
      model.props.PrimaryPart = root;
    }
    root.isCharacter = true;
    // R6's body parts and Motor6Ds, following the drawn rig (runtime/charbody.js); a StarterCharacter keeps its own.
    this.body = custom ? null : new CharacterBody(this.dm, this.char, model, root);
    if (custom) this.char.rootHeight = footDepth(model, root); // (stands on its lowest part)
    if (this.asm) this.asm.dispose();
    this.asm = new CharacterAssembly(this.dm, this.world.scene, this.char, model, root); // (what pushes its parts moves it: runtime/charforces.js)
    if (!custom) hum.props.RigType = this.char.rig ? 'R15' : 'R6';
    // Its description (Humanoid:GetAppliedDescription): the place's (StarterPlayer's), else none.
    const sd = this.dm.service('StarterPlayer').children.find(c => c.ClassName === 'HumanoidDescription');
    if (sd && !custom) keepDescription(hum, this.dm.clone(sd)); // (under the Humanoid, as Roblox keeps it)
    // An R15 character's body scale values, its description's (BODY_SCALES).
    if (this.char.rig && !custom) {
      const kept = hum.children.find(c => c.ClassName === 'HumanoidDescription'), D = (kept || new Instance(this.dm, 'HumanoidDescription')).props;
      for (const [name, k] of Object.entries(BODY_SCALES)) { const v = this.dm.create('NumberValue'); v.props.Name = name; v.props.Value = D[k]; this.dm.setParent(v, hum); }
    }
    // StarterCharacterScripts go into the new character.
    this.copyInto(this.dm.service('StarterPlayer').children.find(c => c.ClassName === 'StarterCharacterScripts'), model);
    this.model = model; this.humanoid = hum; this.root = root;
    this.neck = (function find(i) { for (const c of i.children) { if (c.ClassName === 'Motor6D' && c.props.Name === 'Neck') return c; const f = find(c); if (f) return f; } return null; })(model);
    this.dead = false; this.respawnAt = null; this.regenAt = null;
    const { foot, yaw, at } = this.spawnPoint(player);
    this.char.respawn(foot, yaw);
    this.char.setVisible(!custom);
    if (custom) { // (the whole model to the spawn: its root where the capsule stands, its parts with it)
      const was = root.props.CFrame;
      this.syncRoot();
      const d = root.props.CFrame.mul(was.inverse());
      const walk = i => { for (const c of i.children) { if (c !== root && isA(c.ClassName, 'BasePart') && c.props.CFrame) { const cf = d.mul(c.props.CFrame); c.props.CFrame = cf; c.props.Position = new V3(cf.x, cf.y, cf.z); } walk(c); } };
      walk(model);
    }
    this.syncRoot();
    if (this.body) this.body.update();
    player.props.Character = model;
    this.dm.setParent(model, this.dm.workspace);
    // Spawned on a SpawnLocation with a Duration: a ForceField for that many seconds ("If Duration is zero, the
    // ForceField will never be enabled"; classes/SpawnLocation.yaml, ForceField.yaml).
    this.spawnFF = null;
    if (at && at.props.Duration > 0 && !this.noSpawnForceField) { const ff = this.dm.create('ForceField'); this.dm.setParent(ff, model); this.spawnFF = { ff, until: (this.time || 0) + at.props.Duration }; }
    const cam = this.dm.workspace.props.CurrentCamera; // Roblox's camera scripts follow the new Humanoid
    if (cam && !cam.destroyed) this.dm.set(cam, 'CameraSubject', hum);
    // Each spawn: PlayerGui is emptied (except ScreenGuis with ResetOnSpawn off)
    // and refilled from StarterGui; the Backpack from StarterPack and the player's StarterGear.
    const gui = player.children.find(c => c.ClassName === 'PlayerGui'), pack = player.children.find(c => c.ClassName === 'Backpack');
    if (gui && (this.dm.service('StarterGui').props.ResetPlayerGuiOnSpawn !== false || !player.guiFilled)) { // (ResetPlayerGuiOnSpawn off: only the first spawn)
      player.guiFilled = true;
      const kept = new Set(gui.children.filter(c => c.props.ResetOnSpawn === false).map(c => c.props.Name));
      for (const c of gui.children.slice()) if (c.props.ResetOnSpawn !== false) this.dm.destroy(c);
      for (const c of this.dm.service('StarterGui').children) if (!(c.props.ResetOnSpawn === false && kept.has(c.props.Name))) { const k = this.dm.clone(c); if (k) this.dm.setParent(k, gui); }
    }
    // "When a player spawns, the contents of that player's StarterGear is copied into the player's Backpack" (OURS: after StarterPack's).
    if (pack) { for (const c of pack.children.slice()) this.dm.destroy(c); this.copyInto(this.dm.service('StarterPack'), pack); this.copyInto(player.children.find(c => c.ClassName === 'StarterGear'), pack); }
    this.onSpawn && this.onSpawn(model);
    this.dm.fire(player, 'CharacterAdded', [model]);
    // Its appearance loads with it (OURS): CharacterAppearanceLoaded right after ("4. The character appearance
    // initializes. 5. Player.CharacterAppearanceLoaded fires.").
    player.appearanceLoaded = true;
    this.dm.fire(player, 'CharacterAppearanceLoaded', [model]);
  }

  copyInto(from, to) { if (from && to) for (const c of from.children) { const k = this.dm.clone(c); if (k) this.dm.setParent(k, to); } }

  changed(inst, key) {
    // A script moving the root part teleports the character (obby teleporters).
    // Setting its CFrame also turns the character to the CFrame's facing.
    if (inst === this.root && key === 'CFrame' && !this.dead) {
      const cf = inst.props.CFrame, look = [-cf.m[5], -cf.m[11]]; // LookVector's x and z
      const turned = Math.hypot(look[0], look[1]) > 1e-3;
      this.char.teleport(new Vector3(cf.x, cf.y - (this.char.rootHeight || 3), cf.z), turned ? Math.atan2(look[0], look[1]) : undefined); // (the root's height above the feet: R6 3, R15 its body's)
      if (this.humanoid) endWalk(this.humanoid, false); // a teleport ends a MoveTo
      return;
    }
    // The character's BodyColors recolour its body (a generated one: Character.setColors).
    if (this.body && inst === this.body.bodyColors && /Color3$/.test(key)) { const c = inst.props[key]; this.char.setColors({ [key.slice(0, -6)]: [c.r, c.g, c.b] }); return; }
    // RequiresNeck (classes/Humanoid.yaml): the character dies once its Neck Motor6D is removed or disconnected "even
    // momentarily": looked at on every change to the joint, or a part it joins leaving (Head:Destroy()).
    if (this.neck && !this.dead && (inst === this.neck ? key === 'Part0' || key === 'Part1' || key === 'Parent' : key === 'Parent' && (inst === this.neck.props.Part0 || inst === this.neck.props.Part1))) this.checkNeck();
    if (inst !== this.humanoid) return;
    if (key === 'Health') {
      this.dm.fire(inst, 'HealthChanged', [inst.props.Health]);
      if (inst.props.Health <= 0 && !this.dead && !(inst.stateDisabled && inst.stateDisabled.has('Dead'))) this.die(); // (SetStateEnabled(Dead, false) keeps it alive)
    }
    if (key === 'ForceDead' && !this.dead) { inst.forceDead = false; this.die(); } // ChangeState(Dead)
  }

  // Capture the flag (classes/Flag.yaml, FlagStand.yaml; DataModel's Flag and FlagStand): the local character touching a
  // Flag's Handle takes the flag (not its own team's, and not while carrying one); carrying another team's flag onto a
  // FlagStand of its own TeamColor, the stand fires FlagCaptured(player) and the flag goes back where it started.
  flagTouch(part, hit) {
    const m = this.model, mine = i => { for (let a = i; a; a = a.parent) if (a === m) return true; return false; };
    if (!m || this.dead || !hit || !mine(hit)) return;
    const same = (a, b) => a && b && a.number === b.number, P = this.player.props;
    const carried = m.children.find(c => isA(c.ClassName, 'Flag'));
    if (part.ClassName === 'FlagStand') {
      if (!carried || same(carried.props.TeamColor, part.props.TeamColor) || P.Neutral || !same(P.TeamColor, part.props.TeamColor)) return;
      this.dm.fire(part, 'FlagCaptured', [this.player]);
      this.flagHome(carried);
      return;
    }
    const flag = part.parent;
    if (flag.parent === m || carried || (!P.Neutral && same(P.TeamColor, flag.props.TeamColor))) return;
    if (!flag.home) flag.home = part.props.CFrame;
    this.dm.setParent(flag, m); // (into the hand: runtime/tools.js equips a tool put in the character)
  }
  // A captured flag back where it was first taken from (its Handle's place then: by its own stand).
  flagHome(flag) {
    const h = flag.children.find(c => c.props.Name === 'Handle' && isA(c.ClassName, 'BasePart'));
    // Let go of it first: the hand's RightGrip (runtime/tools.js lets go only next frame) would carry the character
    // along to the flag's home, where it would take the flag again.
    const grip = h && this.model && this.model.children.flatMap(p => p.children).find(w => w.props.Name === 'RightGrip' && w.props.Part1 === h);
    if (grip) this.dm.destroy(grip);
    this.dm.setParent(flag, this.dm.workspace);
    if (h && flag.home) { this.dm.set(h, 'CFrame', flag.home); this.dm.set(h, 'AssemblyLinearVelocity', new V3(0, 0, 0)); }
  }
  // The Neck still joining two parts of the character (Part0, Part1 and the joint itself inside it).
  checkNeck() {
    const n = this.neck, h = this.humanoid, m = this.model, inside = i => { for (let p = i; p; p = p.parent) if (p === m) return true; return false; };
    if (!h || h.props.RequiresNeck === false || (h.stateDisabled && h.stateDisabled.has('Dead'))) return;
    if (!(inside(n) && n.props.Part0 && n.props.Part1 && inside(n.props.Part0) && inside(n.props.Part1))) this.dm.set(h, 'Health', 0);
  }

  die() {
    this.dead = true;
    this.char.dead = true;
    // A StarterCharacter with BreakJointsOnDeath: its joints break and its parts fall apart (the drawn death clip is the
    // generated body's).
    if (this.custom && this.humanoid.props.BreakJointsOnDeath !== false) {
      const joints = []; const walk = i => { for (const c of i.children) { if (isA(c.ClassName, 'JointInstance')) joints.push(c); walk(c); } }; walk(this.model);
      for (const j of joints) this.dm.destroy(j);
    }
    this.clearFall();
    this.dm.fire(this.humanoid, 'Died', []);
    this.onDied && this.onDied();
    this.respawnAt = this.time + this.service.props.RespawnTime;
  }

  // Where the body will lie: the death clip's footprint (measured from the
  // clip) must not cut into a part. Try the current facing, then turned, then
  // slid back a little; the floor itself is excluded (the box starts 0.2 up).
  clearFall() {
    const c = this.char, box = c.deadBox;
    if (!box) return;
    const f = c.holder.position.clone();
    // The lying body as two capsules along its length (the measured die pose,
    // in the character's frame: feet at the origin, facing +Z), lifted 0.2
    // off the floor so the floor itself doesn't count.
    const r = Math.min(0.75, (box.max.x - box.min.x) / 4), y = f.y + 0.2 + r;
    const free = (yaw, shift) => {
      const cs = Math.cos(yaw), sn = Math.sin(yaw);
      const at = (lx, lz) => [f.x + lx * cs + (lz - shift) * sn, f.z - lx * sn + (lz - shift) * cs];
      for (const lx of [box.min.x + r, box.max.x - r]) {
        const [x0, z0] = at(lx, box.min.z + r), [x1, z1] = at(lx, box.max.z - r);
        for (const [inst, e] of this.world.parts) {
          if (inst.isCharacter || !inst.props.CanCollide) continue;
          if (this.world.capsuleMeets(inst, e, [x0, y, z0], [x1, y, z1], r)) return false;
        }
      }
      return true;
    };
    for (const shift of [0, 0.5, 1, 1.5, 2]) for (const turn of [0, Math.PI, Math.PI / 2, -Math.PI / 2]) {
      if (!free(c.yaw + turn, shift)) continue;
      c.yaw += turn;
      if (shift) c.teleport(new Vector3(f.x - Math.sin(c.yaw) * shift, f.y, f.z - Math.cos(c.yaw) * shift));
      c.dead = true;
      return;
    }
  }

  // The Humanoid's properties drive the controller each frame.
  applyHumanoid() {
    const h = this.humanoid.props, p = this.char.p;
    p.WalkSpeed = h.WalkSpeed;
    p.JumpPower = h.UseJumpPower ? h.JumpPower : Math.sqrt(2 * this.gravity * Math.max(0, h.JumpHeight));
    p.AutoJumpEnabled = h.AutoJumpEnabled && (this.player ? this.player.props.AutoJumpEnabled : true);
    p.MaxSlopeAngle = Math.min(89, Math.max(0, h.MaxSlopeAngle));
    p.AutoRotate = h.AutoRotate !== false; // (runtime/character.js: turning to face the way it walks)
    p.Free = !!h.PlatformStand || h.EvaluateStateMachine === false; // (the Humanoid moves nothing: runtime/character.js)
  }

  // Before the character steps: input-side state (a script setting Humanoid.Jump).
  preStep() {
    if (!this.humanoid) return false;
    this.applyHumanoid();
    const j = this.humanoid.props.Jump;
    if (j) this.humanoid.props.Jump = false; // Roblox clears it once the jump is taken
    return j;
  }

  // After the character steps: root part, events, touches, death and respawn.
  postStep(t) {
    this.time = t;
    // Player.Idled: two minutes after the last input, then every 30 seconds while idle (dm.lastActive: the page's input).
    const me = this.player, idle = (this.dm.clock || 0) - (this.dm.lastActive ?? 0);
    if (me && idle >= 120) { const n = Math.floor((idle - 120) / 30); if (this.idledAt !== n) { this.idledAt = n; this.dm.fire(me, 'Idled', [idle]); } } else this.idledAt = -1;
    if (this.spawnFF && t >= this.spawnFF.until) { const f = this.spawnFF.ff; this.spawnFF = null; if (!f.destroyed && f.parent) this.dm.destroy(f); }
    if (this.pendingSpawn) { this.pendingSpawn = false; this.spawn(this.player); return; }
    if (!this.humanoid) return;
    // A script removed the character (Destroy, or parented it away): no body
    // to drive; it comes back after RespawnTime like a death.
    if (!this.removed && (this.model.destroyed || !this.world.inWorkspace(this.model) || this.humanoid.destroyed || this.root.destroyed)) {
      this.endTouches();
      this.removed = true; this.dead = true; this.char.dead = true;
      this.char.setVisible(false);
      this.respawnAt = t + this.service.props.RespawnTime;
    }
    if (this.removed) {
      if (this.respawnAt !== null && t >= this.respawnAt && this.service.props.CharacterAutoLoads) this.spawn(this.player);
      return;
    }
    const c = this.char;
    this.syncRoot();
    const dt = this.lastPost === undefined ? 0 : Math.max(0, t - this.lastPost); this.lastPost = t;
    if (this.asm) this.asm.sync(dt); // (its parts' AssemblyLinearVelocity)
    if (this.body) this.body.update(dt);
    if (this.custom) this.swingLimbs(dt);
    this.events.step(c, this.humanoid); // MoveDirection, FloorMaterial, Jumping, FreeFalling, Running
    if (!this.dead) this.events.touches(c, this.humanoid, this.root, this.others());
    if (!this.dead) this.regen(t);
    const W = this.dm.workspace.props;
    if (!this.dead && W.FallHeightEnabled !== false && c.footY < W.FallenPartsDestroyHeight) this.dm.set(this.humanoid, 'Health', 0);
    this.seats(t);
    // The capsule collides as its HumanoidRootPart's collision group (OURS: Roblox's character is its parts; here one capsule).
    const grp = this.root.props.CollisionGroup || 'Default', gk = grp + '#' + (this.dm.groups ? this.dm.groups.version : 0);
    if (c.groupKey !== gk && this.dm.groups) { c.groupKey = gk; c.setCapsuleMasks(...this.dm.groups.masks(grp)); }
    if (this.dead && this.respawnAt !== null && t >= this.respawnAt && this.service.props.CharacterAutoLoads) this.spawn(this.player);
  }

  // A StarterCharacter with R6's joint names and no Animate script of its own swings its limbs through the Motors'
  // DesiredAngle, as classic R6 animation did (OURS: our own swing, standing in for the Animate script Roblox gives every
  // player's character; its amplitude and timing are ours): walking, the arms and legs swing opposite, faster as it goes
  // faster; in the air, arms up; seated, legs forward; else still. Dead, nothing.
  swingLimbs(dt) {
    const m = this.model;
    if (this.dead || m.children.some(c => (c.ClassName === 'LocalScript' || c.ClassName === 'Script') && c.props.Name === 'Animate')) return;
    if (!this.limbs || this.limbs.model !== m) {
      const find = n => { const w = i => { for (const c of i.children) { if (isA(c.ClassName, 'Motor') && c.props.Name === n) return c; const r = w(c); if (r) return r; } return null; }; return w(m); };
      this.limbs = { model: m, RS: find('Right Shoulder'), LS: find('Left Shoulder'), RH: find('Right Hip'), LH: find('Left Hip'), phase: 0 };
    }
    const L = this.limbs, c = this.char, speed = Math.hypot(c.velocity.x, c.velocity.z);
    let rs = 0, ls = 0, rh = 0, lh = 0;
    if (c.state === 'sit') { rh = Math.PI / 2; lh = -Math.PI / 2; }
    else if (!c.grounded) { rs = Math.PI; ls = -Math.PI; }
    else if (speed > 0.5) { L.phase += speed * dt * 0.56; const a = 0.9 * Math.sin(L.phase); rs = a; ls = a; rh = -a; lh = -a; }
    else L.phase = 0;
    for (const [j, v] of [[L.RS, rs], [L.LS, ls], [L.RH, rh], [L.LH, lh]]) {
      if (!j || j.destroyed) continue;
      if (j.props.MaxVelocity !== 0.15) this.dm.set(j, 'MaxVelocity', 0.15);
      if (j.props.DesiredAngle !== v) this.dm.set(j, 'DesiredAngle', v);
    }
  }

  // Roblox's default Health script: while hurt, every 1 s regain 1% of MaxHealth per second elapsed.
  regen(t) {
    const h = this.humanoid.props;
    if (h.Health >= h.MaxHealth) { this.regenAt = null; return; }
    if (this.regenAt == null) this.regenAt = t + 1;
    if (t >= this.regenAt - 1e-6) {
      this.dm.set(this.humanoid, 'Health', Math.min(h.MaxHealth, h.Health + 0.01 * h.MaxHealth));
      this.regenAt += 1; // from the last mark, so the steps don't drift a frame late each time
    }
  }

  // Seats (web/datamodel.js Seat, VehicleSeat): sitting down on touch, getting up, and driving a VehicleSeat's hinges.
  seats(t) {
    const H = this.humanoid.props, c = this.char;
    if (this.boarded) { this.ride(); return; }
    if (this.seated) {
      const { seat, weld } = this.seated;
      if (c.wantsUp || this.dead || weld.destroyed || weld.parent !== seat || seat.destroyed || !this.world.inWorkspace(seat) || seat.props.Disabled || !H.Sit) this.unseat(c.wantsUp && !this.dead);
      else if (seat.ClassName === 'VehicleSeat') this.drive(seat, this.driveInput);
      return;
    }
    if (this.floorSit) { if (c.wantsUp || !H.Sit || this.dead) { this.floorSit = false; if (H.Sit) this.dm.set(this.humanoid, 'Sit', false); c.stand(c.wantsUp && !this.dead); } return; }
    if (this.dead) return;
    for (const part of this.events.touching) if ((part.ClassName === 'Seat' || part.ClassName === 'VehicleSeat') && !part.props.Disabled && !part.props.Occupant && !((this.cooldown.get(part) || 0) > t)) { this.seatOn(part); return; }
    for (const part of this.events.touching) if (part.ClassName === 'SkateboardPlatform' && !part.props.ControllingHumanoid && !((this.cooldown.get(part) || 0) > t) && this.world.inWorkspace(part)) { this.board(part); return; }
    // Sit set true with no seat: down where it stands until it jumps (OURS: Roblox's "trip over").
    if (H.Sit) { this.floorSit = true; const cf = this.root.props.CFrame, low = new CF([cf.x, cf.y - 1, cf.z, ...cf.m.slice(3)]); c.sit(() => low); }
  }
  seatOn(seat) {
    const dm = this.dm, w = dm.create('Weld'), C0 = new CF([0, 0.5, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1]), C1 = new CF([0, -1.5, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1]), off = C0.mul(C1.inverse());
    Object.assign(w.props, { Name: 'SeatWeld', Part0: seat, Part1: this.root, C0, C1 });
    dm.setParent(w, seat);
    this.seated = { seat, weld: w };
    this.char.sit(() => seat.destroyed ? null : seat.props.CFrame.mul(off));
    dm.set(seat, 'Occupant', this.humanoid); dm.set(this.humanoid, 'SeatPart', seat);
    if (!this.humanoid.props.Sit) dm.set(this.humanoid, 'Sit', true);
    dm.fire(this.humanoid, 'Seated', [true, seat]);
  }
  unseat(jump) {
    const dm = this.dm, { seat, weld } = this.seated;
    this.seated = null;
    if (!weld.destroyed) dm.destroy(weld);
    if (seat.props.Occupant === this.humanoid) dm.set(seat, 'Occupant', null);
    if (seat.ClassName === 'VehicleSeat') this.drive(seat, [0, 0]);
    dm.set(this.humanoid, 'SeatPart', null);
    if (this.humanoid.props.Sit) dm.set(this.humanoid, 'Sit', false);
    this.cooldown.set(seat, (this.time || 0) + 3);
    // Up onto the seat's top, then the jump (the body sat inside the seat's box).
    const cf = seat.props.CFrame, top = seat.destroyed ? null : cf.y + seat.props.Size.y / 2, foot = this.char.holder.position;
    if (top !== null) this.char.teleport(new Vector3(foot.x, Math.max(foot.y, top), foot.z));
    this.char.stand(jump);
    dm.fire(this.humanoid, 'Seated', [false, null]);
  }
  // A SkateboardPlatform (datamodel.js): stepped onto, the character stands on it, carried by it (OURS: no joint; its
  // root kept on the board's top), until it jumps off.
  board(b) {
    const dm = this.dm, ctl = dm.create('SkateboardController');
    this.boarded = { board: b, ctl, phase: 'Stopped' };
    const set = (i, k, v) => { if (i.props[k] !== v) { i.props[k] = v; dm.fire(i, 'Changed', [k]); } }; // (read-only to scripts)
    set(b, 'ControllingHumanoid', this.humanoid); set(b, 'Controller', ctl);
    this.char.sit(() => b.destroyed ? null : b.props.CFrame.mul(new CF([0, b.props.Size.y / 2 + (this.char.rootHeight || 3), 0, 1, 0, 0, 0, 1, 0, 0, 0, 1])), true);
    dm.fire(b, 'Equipped', [this.humanoid, ctl]); dm.fire(b, 'equipped', [this.humanoid, ctl]);
  }
  unboard(jump) {
    const dm = this.dm, { board: b, ctl } = this.boarded;
    this.boarded = null;
    const set = (i, k, v) => { if (i.props[k] !== v) { i.props[k] = v; dm.fire(i, 'Changed', [k]); } };
    set(b, 'ControllingHumanoid', null); set(b, 'Controller', null); set(b, 'Throttle', 0); set(b, 'Steer', 0);
    if (ctl.held && ctl.held.size) { ctl.held.clear(); dm.fire(ctl, 'ButtonChanged', [enumItemOf('Button', 'Jump')]); }
    this.cooldown.set(b, (this.time || 0) + 1);
    this.char.stand(jump);
    dm.fire(b, 'Unequipped', [this.humanoid]); dm.fire(b, 'unequipped', [this.humanoid]);
  }
  // Riding: the input is the board's Throttle and Steer (and its controller's floats); the board rolls along its front
  // (its LookVector, flat) toward Throttle x 1.5 x WalkSpeed (OURS), 30 studs/s² (OURS); without Throttle StickyWheels
  // stops it as fast, else it coasts (2 studs/s²); Steer turns it at 2.5 rad/s (OURS). Its MoveState: Pushing, Coasting,
  // Stopping, Stopped (OURS: never AirFree).
  ride() {
    const dm = this.dm, R = this.boarded, b = R.board, c = this.char, H = this.humanoid.props;
    if (c.wantsUp || this.dead || b.destroyed || !this.world.inWorkspace(b)) { this.unboard(c.wantsUp && !this.dead); return; }
    const [x, y] = this.driveInput || [0, 0], sx = Math.max(-1, Math.min(1, x || 0)), ty = Math.max(-1, Math.min(1, y || 0)), C = R.ctl;
    const ax = (k, v) => { if (C.props[k] !== v) { C.props[k] = v; dm.fire(C, 'Changed', [k]); dm.fire(C, 'AxisChanged', [k]); } };
    ax('Throttle', ty); ax('Steer', sx);
    const thr = Math.abs(ty) > 0.1 ? Math.sign(ty) : 0, st = Math.abs(sx) > 0.1 ? Math.sign(sx) : 0;
    if (b.props.Throttle !== thr) dm.set(b, 'Throttle', thr);
    if (b.props.Steer !== st) dm.set(b, 'Steer', st);
    const jump = c.jumpHeld ? true : false, had = !!(C.held && C.held.has('Jump'));
    if (jump !== had) { C.held = C.held || new Set(); if (jump) C.held.add('Jump'); else C.held.delete('Jump'); dm.fire(C, 'ButtonChanged', [enumItemOf('Button', 'Jump')]); }
    const cf = b.props.CFrame, f = [-cf.m[5], -cf.m[11]], n = Math.hypot(f[0], f[1]) || 1, fx = f[0] / n, fz = f[1] / n;
    const v = b.props.AssemblyLinearVelocity || new V3(0, 0, 0), along = v.x * fx + v.z * fz, dt = 1 / 60;
    const want = thr * 1.5 * (H.WalkSpeed || 16), acc = thr ? 30 : b.props.StickyWheels ? 30 : 2;
    const next = along + Math.max(-acc * dt, Math.min(acc * dt, (thr ? want : 0) - along));
    if (b.props.Anchored) { // (an anchored board moves itself: OURS)
      const yaw = -st * 2.5 * dt, nc = CF.fromOrientation(cf.x + fx * next * dt, cf.y, cf.z + fz * next * dt, 0, 0, 0).mul(CF.fromOrientation(0, 0, 0, 0, yaw * 180 / Math.PI, 0)).mul(new CF([0, 0, 0, ...cf.m.slice(3)]));
      dm.set(b, 'CFrame', nc); R.speed = next;
    } else {
      dm.set(b, 'AssemblyLinearVelocity', new V3(fx * next, v.y, fz * next));
      dm.set(b, 'AssemblyAngularVelocity', new V3(0, -st * 2.5, 0));
    }
    const state = thr ? 'Pushing' : Math.abs(next) > 0.5 ? (b.props.StickyWheels ? 'Stopping' : 'Coasting') : 'Stopped';
    if (state !== R.phase) { const old = R.phase; R.phase = state; dm.fire(b, 'MoveStateChanged', [enumItemOf('MoveState', state), enumItemOf('MoveState', old)]); }
  }
  // A VehicleSeat's inputs, and the hinges it drives.
  drive(seat, [x, y]) {
    const dm = this.dm, P = seat.props, sx = Math.max(-1, Math.min(1, x || 0)), ty = Math.max(-1, Math.min(1, y || 0));
    const set = (k, v) => { if (P[k] !== v) dm.set(seat, k, v); };
    set('ThrottleFloat', ty); set('SteerFloat', sx); set('Throttle', Math.abs(ty) > 0.1 ? Math.sign(ty) : 0); set('Steer', Math.abs(sx) > 0.1 ? Math.sign(sx) : 0);
    const asm = dm.assemblies.assemblyOf(seat), mine = new Set(asm ? asm.parts : [seat]), hinges = [];
    const walk = i => { for (const ch of i.children) { if (ch.ClassName === 'HingeConstraint' && ch.props.Enabled) hinges.push(ch); walk(ch); } };
    walk(dm.workspace);
    let n = 0, mass = 0;
    for (const p of mine) if (!p.isCharacter && !p.props.Massless) mass += partMass(p);
    const drv = [];
    for (const h of hinges) {
      const a0 = h.props.Attachment0, a1 = h.props.Attachment1, p0 = a0 && a0.parent, p1 = a1 && a1.parent;
      if (!p0 || !p1) continue;
      const in0 = mine.has(p0), in1 = mine.has(p1);
      if (in0 === in1) continue; // (the hinge must join the seat's assembly to a part outside it)
      const act = h.props.ActuatorType && (h.props.ActuatorType.name || h.props.ActuatorType);
      if (act !== 'Motor' && act !== 'Servo') continue;
      n++; drv.push([h, act, in0 ? p1 : p0, in0 ? 1 : -1, a0]);
    }
    if (P.AreHingesDetected !== n) { P.AreHingesDetected = n; dm.fire(seat, 'Changed', ['AreHingesDetected']); }
    const m = seat.props.CFrame.m, look = [-m[5], -m[8], -m[11]], up = [0, 1, 0], roll = [up[1] * look[2] - up[2] * look[1], up[2] * look[0] - up[0] * look[2], up[0] * look[1] - up[1] * look[0]];
    const motors = drv.filter(d => d[1] === 'Motor').length || 1;
    for (const d of drv) if (!d[2].props.Massless) mass += partMass(d[2]); // (the vehicle's mass: its assembly and the driven parts)
    for (const [h, act, wheel, sign, a0] of drv) {
      const ax = dm.attachmentWorld(a0).WorldCFrame.m, axis = [ax[3], ax[6], ax[9]]; // (the hinge turns about Attachment0's X)
      if (act === 'Motor') {
        // Its radius: a Cylinder's round face (Y and Z), a Ball's; any other shape, its two sides across the hinge's axis.
        const S = wheel.props.Size, sh = wheel.props.Shape && (wheel.props.Shape.name || wheel.props.Shape), wm = wheel.props.CFrame.m;
        const along = [0, 1, 2].map(i => Math.abs(axis[0] * wm[3 + i] + axis[1] * wm[6 + i] + axis[2] * wm[9 + i])), k = along.indexOf(Math.max(...along)), dims = [S.x, S.y, S.z];
        const r = Math.max(0.1, (sh === 'Cylinder' ? Math.min(S.y, S.z) : sh === 'Ball' ? Math.min(S.x, S.y, S.z) : Math.min(...dims.filter((_, i) => i !== k))) / 2);
        const w = ty * P.MaxSpeed / r * sign * (axis[0] * roll[0] + axis[1] * roll[1] + axis[2] * roll[2]);
        if (h.props.AngularVelocity !== w) dm.set(h, 'AngularVelocity', w);
        const tq = Math.max(1, mass * Math.max(0, P.Torque) * 2 * r / motors * 1.5);
        if (h.props.MotorMaxTorque !== tq) dm.set(h, 'MotorMaxTorque', tq);
      } else {
        const ang = -sx * Math.min(45, 30 * Math.max(0, P.TurnSpeed)) * Math.sign(axis[1] || 1) * sign;
        if (h.props.TargetAngle !== ang) dm.set(h, 'TargetAngle', ang);
      }
    }
  }

  syncRoot() {
    // Physics-driven, like Roblox: written straight to the props (no Changed per frame).
    const f = this.char.holder.position, P = this.root.props;
    let oy = this.char.yaw / DEG - 180; // Roblox: 0 = facing -Z
    oy = ((oy + 180) % 360 + 360) % 360 - 180;
    P.CFrame = CF.fromOrientation(f.x, f.y + (this.char.rootHeight || 3), f.z, 0, oy, 0); // R6: 3 studs up; R15: its body's root
    P.Position = new V3(P.CFrame.x, P.CFrame.y, P.CFrame.z);
    P.Orientation = new V3(0, oy, 0);
  }

}
