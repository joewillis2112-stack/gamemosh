// Classes that were missing outright (mashup-research/STUDIO_MISSING_CLASSES_2026-12-06.md), from Luau, against the
// creator docs:
// - AnimationController: its Animator's tracks move a plain part model through its Motor6Ds (classes/AnimationController.yaml);
// - RigidConstraint: two attachments' parts held together, the attachments meeting (classes/RigidConstraint.yaml);
// - DataStoreOptions.AllScopes, DataStoreIncrementOptions' metadata, ExperienceInviteOptions, BinaryStringValue;
// - WorldModel and ViewportFrame (the scripts' side; drawn: test/scenarios/viewportframe.mjs).
import createLuau from '../web/luau.mjs';
import { DataModel, Instance } from '../web/datamodel.js';
import { startLuau } from '../web/luau.js';

const out = [];
const dm = new DataModel();
const vm = await startLuau(createLuau, dm, (s, lvl) => out.push((lvl === 2 ? 'ERR ' : '') + s));
const pl = new Instance(dm, 'Player'); Object.assign(pl.props, { Name: 'Ann', UserId: 42 });
dm.setParent(pl, dm.service('Players')); dm.service('Players').props.LocalPlayer = pl;
let t = 0, fails = 0;
const frame = (n = 1) => { for (let i = 0; i < n; i++) { t += 1 / 60; dm.stepClock(1 / 60); dm.stepAnimations(1 / 60); dm.flushDeferred(); vm.step(t); vm.flush(); } };
const check = (ok, what) => { console.log((ok ? 'ok   ' : 'FAIL ') + what); if (!ok) fails++; };
const said = tag => out.filter(l => l === tag || l.startsWith(tag + ' ')).map(l => l.slice(tag.length + 1));
const run = (src, n = 4) => { vm.run('nc', src); frame(n); };

// AnimationController: a base and a lid joined by a Motor6D at the lid's back edge; a sequence opens the lid 90° (about
// -X) over 1 s, linearly. After n frames the track's time is n/60.
run(`local m = Instance.new("Model") m.Name = "Chest"
local base = Instance.new("Part") base.Name = "Base" base.Anchored = true base.Size = Vector3.new(4, 2, 2) base.CFrame = CFrame.new(0, 1, 0) base.Parent = m
local lid = Instance.new("Part") lid.Name = "Lid" lid.Size = Vector3.new(4, 0.5, 2) lid.CFrame = CFrame.new(0, 2.25, 0) lid.Parent = m
local j = Instance.new("Motor6D") j.Part0 = base j.Part1 = lid j.C0 = CFrame.new(0, 1, -1) j.C1 = CFrame.new(0, -0.25, -1) j.Parent = base
local ac = Instance.new("AnimationController") ac.Parent = m
local animator = Instance.new("Animator") animator.Parent = ac
m.Parent = workspace
local ks = Instance.new("KeyframeSequence") ks.Name = "Open" ks.Loop = false ks.Parent = game:GetService("ReplicatedStorage")
local function kf(time, deg)
  local k = Instance.new("Keyframe") k.Time = time
  local root = Instance.new("Pose") root.Name = "Base" root.Weight = 0 root.Parent = k
  local p = Instance.new("Pose") p.Name = "Lid" p.CFrame = CFrame.Angles(math.rad(deg), 0, 0) p.Parent = root
  k.Parent = ks
end
kf(0, 0) kf(1, -90)
local anim = Instance.new("Animation") anim.Name = "Open" anim.AnimationId = "studio://ReplicatedStorage.Open"
ac.AnimationPlayed:Connect(function(tr) print("played", tr.Name) end)
local track = animator:LoadAnimation(anim)
track:Play(0)
print("lid0", lid.Position)`, 31);
const lidAt = () => { const lid = dm.workspace.children.find(c => c.props.Name === 'Chest').children.find(c => c.props.Name === 'Lid'); return lid.props.CFrame; };
const half = lidAt();
frame(26);
const end = lidAt();
// The hinge (0, 2, -1); the lid's centre sits (0, 0.25, 1) from it, turned by the pose's angle about X.
const want = frames => { const a = -Math.PI / 2 * Math.min(1, frames / 60); return [2 + 0.25 * Math.cos(a) - Math.sin(a), -1 + 0.25 * Math.sin(a) + Math.cos(a)]; };
const near = (cf, frames) => { const [y, z] = want(frames); return Math.abs(cf.y - y) < 0.01 && Math.abs(cf.z - z) < 0.01 && Math.abs(cf.x) < 1e-6; };
check(said('played')[0] === 'Open', `AnimationController.AnimationPlayed (${said('played')[0]})`);
check(near(half, 31), `about halfway the Motor6D's Transform has turned the lid about its hinge (${[half.x, half.y, half.z].map(v => v.toFixed(3))}; want ${want(31).map(v => v.toFixed(3))})`);
check(near(end, 57), `near the end it stands almost upright (${[end.x, end.y, end.z].map(v => v.toFixed(3))}; want ${want(57).map(v => v.toFixed(3))})`);
frame(20);
const after = lidAt();
check(Math.abs(after.y - 2.25) < 0.02 && Math.abs(after.z) < 0.02, `the track over and faded out, the lid goes back to its rest (${[after.x, after.y, after.z].map(v => v.toFixed(2))})`);
run(`print("ac", #workspace.Chest.AnimationController:GetPlayingAnimationTracks(), typeof(workspace.Chest.AnimationController:LoadAnimation(Instance.new("Animation"))))`);
check(said('ac')[0] === '0 Instance', `GetPlayingAnimationTracks; the deprecated LoadAnimation still loads (${said('ac')[0]})`);

// RigidConstraint: the second part is moved so its attachment meets the first's, and follows it.
run(`local a = Instance.new("Part") a.Name = "RA" a.Anchored = true a.CFrame = CFrame.new(10, 5, 0) a.Parent = workspace
local b = Instance.new("Part") b.Name = "RB" b.CFrame = CFrame.new(30, 5, 0) b.Parent = workspace
local a0 = Instance.new("Attachment") a0.Position = Vector3.new(0, 1, 0) a0.Parent = a
local a1 = Instance.new("Attachment") a1.Position = Vector3.new(0, -1, 0) a1.Parent = b
local rc = Instance.new("RigidConstraint") rc.Attachment0 = a0 rc.Attachment1 = a1 rc.Parent = a
task.wait()
print("rigid", b.Position, rc.Active, b.AssemblyRootPart == a)
a.CFrame = CFrame.new(0, 20, 0) * CFrame.Angles(0, 0, math.rad(90))
task.wait()
print("rigid2", string.format("%.2f %.2f %.2f", b.Position.X, b.Position.Y, b.Position.Z))
rc.Enabled = false task.wait()
print("rigid3", rc.Active, b.AssemblyRootPart == b)`);
check(said('rigid')[0] === '10, 7, 0 true true', `RigidConstraint: the attachments meet; one assembly (${said('rigid')[0]})`);
check(said('rigid2')[0] === '-2.00 20.00 0.00', `the joined part follows its partner, turned with it (${said('rigid2')[0]})`);
check(said('rigid3')[0] === 'false true', `disabled, it lets go (${said('rigid3')[0]})`);

// Data stores: all scopes, increment metadata.
run(`local DSS = game:GetService("DataStoreService")
local scoped = DSS:GetDataStore("Homes", "houses")
scoped:SetAsync("house3", "blue")
local o = Instance.new("DataStoreOptions") o.AllScopes = true o:SetExperimentalFeatures({ v2 = true })
local all = DSS:GetDataStore("Homes", "", o)
print("all", all:GetAsync("houses/house3"), pcall(function() return all:GetAsync("house3") end))
all:SetAsync("global/visits", 1)
print("all2", DSS:GetDataStore("Homes"):GetAsync("visits"), (pcall(DSS.GetDataStore, DSS, "Homes", "houses", o)))
local inc = Instance.new("DataStoreIncrementOptions") inc:SetMetadata({ by = "test" })
scoped:IncrementAsync("count", 2, nil, inc)
local v, info = scoped:GetAsync("count")
print("inc", v, info:GetMetadata().by, inc:GetMetadata().by)
local io = Instance.new("ExperienceInviteOptions") io.PromptMessage = "Come play" io.InviteUser = 43
local bs = Instance.new("BinaryStringValue")
print("misc", io.PromptMessage, io.InviteUser, io.LaunchData == "", bs:IsA("ValueBase"), pcall(function() return bs.Value end))`, 30);
const all = said('all')[0] || '';
check(all.startsWith('blue false') && /scope/.test(all), `AllScopes: keys as scope/key reach that scope's records; a key without its scope errors (${all})`);
check(said('all2')[0] === '1 false', `a write through all scopes lands in its scope; a scope given with AllScopes errors (${said('all2')[0]})`);
check(said('inc')[0] === '2 test test', `IncrementAsync keeps a DataStoreIncrementOptions' metadata (${said('inc')[0]})`);
check(/^Come play 43 true true false/.test(said('misc')[0] || ''), `ExperienceInviteOptions; BinaryStringValue has no scriptable Value (${said('misc')[0]})`);
// Localization: entries, the docs' "Screen" context override, FormatByKey's parameters, locale fallback, errors.
run(`local LS = game:GetService("LocalizationService")
local t = Instance.new("LocalizationTable") t.Parent = LS
t:SetEntries({
  { Key = "", Source = "Screen", Context = "", Example = "", Values = { es = "Mosquitero" } },
  { Key = "", Source = "Screen", Context = "workspace.ComputerScreen.SurfaceGui.TextLabel", Example = "", Values = { es = "Pantalla" } },
  { Key = "Coins", Source = "You have {1} coins", Context = "", Example = "", Values = { ["es-es"] = "Tienes {1} monedas" } },
  { Key = "Greet", Source = "Hi {name}!", Context = "", Example = "", Values = {} },
})
local scr = Instance.new("Part") scr.Name = "ComputerScreen" scr.Parent = workspace
local sg = Instance.new("SurfaceGui") sg.Parent = scr local tl = Instance.new("TextLabel") tl.Parent = sg
local es = LS:GetTranslatorForLocaleAsync("es-ES")
local en = t:GetTranslator("en-us")
print("loc1", es.LocaleId, es:Translate(tl, "Screen"), es:Translate(workspace, "Screen"), es:Translate(tl, "Unknown"))
print("loc2", es:FormatByKey("Coins", { 12 }), en:FormatByKey("Coins", { 3 }), en:FormatByKey("Greet", { name = "Ann" }))
local okNope, errNope = pcall(es.FormatByKey, es, "Nope", {})
print("loc3", (pcall(en.FormatByKey, en, "Greet", { "x" })), (pcall(t.SetEntries, t, { { Key = "K" }, { Key = "K" } })), okNope, errNope)
t:SetEntryValue("Greet", "", "", "fr", "Salut {name} !")
local fr = LS:GetTranslatorForPlayer(game.Players.LocalPlayer) fr = t:GetTranslator("fr-fr")
print("loc4", fr:FormatByKey("Greet", { name = "Bo" }), #t:GetEntries(), #LS:GetTableEntries(tl)[1], t:GetEntries()[3].Values["es-es"])
t:RemoveEntry("Coins", "", "") t:RemoveTargetLocale("es")
print("loc5", #t:GetEntries(), es:Translate(workspace, "Screen"))`, 6);
check(said('loc1')[0] === 'es-es Pantalla Mosquitero Unknown', `Translate: the context override for the screen's label, the plain entry elsewhere, the text itself when nothing matches (${said('loc1')[0]})`);
check(said('loc2')[0] === 'Tienes 12 monedas You have 3 coins Hi Ann!', `FormatByKey: numbered and named parameters; the Source for the source locale (${said('loc2')[0]})`);
check(/^false false false .*Nope/.test(said('loc3')[0] || ''), `errors: a key nobody has, named parameters given an array, a key used twice (${said('loc3')[0]})`);
check(said('loc4')[0] === 'Salut Bo ! 4 4 Tienes {1} monedas', `fr-fr falls back to fr; GetEntries; GetTableEntries (${said('loc4')[0]})`);
check(said('loc5')[0] === '3 Screen', `RemoveEntry; RemoveTargetLocale (${said('loc5')[0]})`);
// WorldRoot is a Model (Roblox's class tree): the Workspace and WorldModels. A WorldModel under a ViewportFrame: Model
// members work; its queries search its own parts alone (classes/WorldModel.yaml: "can be ... spatially queried"), and the
// Workspace's don't find them; ViewportFrame's defaults (classes/ViewportFrame.yaml).
run(`print("tree", workspace:IsA("Model"), workspace:IsA("WorldRoot"), workspace:IsA("PVInstance"))
local sg = Instance.new("ScreenGui") sg.Parent = game:GetService("ReplicatedStorage")
local vf = Instance.new("ViewportFrame") vf.Parent = sg
print("vfdef", vf.Ambient:ToHex(), vf.LightColor:ToHex(), tostring(vf.LightDirection), vf.ImageTransparency, vf.ImageColor3:ToHex(), vf.CurrentCamera)
local wm = Instance.new("WorldModel") wm.Parent = vf
local p = Instance.new("Part") p.Name = "Gem" p.Anchored = true p.Size = Vector3.new(2, 2, 2) p.CFrame = CFrame.new(0, 300, 0) p.Parent = wm
local w = Instance.new("Part") w.Name = "Far" w.Anchored = true w.Size = Vector3.new(2, 2, 2) w.CFrame = CFrame.new(0, 300, -20) w.Parent = workspace
print("wm", wm:IsA("WorldRoot"), wm:IsA("Model"), wm.UseWorkspaceCollisionGroups, tostring(wm:GetPivot().Position))
local r = wm:Raycast(Vector3.new(0, 300, 10), Vector3.new(0, 0, -100)) local r2 = workspace:Raycast(Vector3.new(0, 300, 10), Vector3.new(0, 0, -100))
print("ray", r and r.Instance.Name, r2 and r2.Instance.Name)
print("box", #wm:GetPartBoundsInRadius(Vector3.new(0, 300, -10), 30), #workspace:GetPartBoundsInRadius(Vector3.new(0, 300, 0), 3))
local okc, cam = pcall(function() local c = Instance.new("Camera") c.Parent = vf vf.CurrentCamera = c return vf.CurrentCamera == c end)
print("cam", okc, cam)`, 2);
check(said('tree')[0] === 'true true true', `the Workspace is a WorldRoot, a Model (${said('tree')[0]})`);
check(said('vfdef')[0] === 'c8c8c8 8c8c8c -1, -1, -1 0 ffffff nil', `ViewportFrame defaults: Ambient 200, LightColor 140, LightDirection (-1, -1, -1) (${said('vfdef')[0]})`);
check(said('wm')[0] === 'true true false 0, 300, 0', `WorldModel: a WorldRoot and a Model; its pivot is its parts' (${said('wm')[0]})`);
check(said('ray')[0] === 'Gem Far', `WorldModel:Raycast hits its own part; the Workspace's ray passes it by (${said('ray')[0]})`);
check(said('box')[0] === '1 0', `spatial queries: the WorldModel's parts alone, and not the Workspace's (${said('box')[0]})`);
check(said('cam')[0] === 'true true', `a Camera inside the frame as its CurrentCamera (${said('cam')[0]})`);
// Ray crosses between scripts and the engine (luau/binding.cpp T_RAY): RayValue holds one (default origin and direction
// zero), fires Changed, refuses anything else; a BindableEvent carries one from script to script and it comes back a Ray.
run(`local rv = Instance.new("RayValue")
print("rv0", typeof(rv.Value), tostring(rv.Value.Origin), tostring(rv.Value.Direction))
rv.Changed:Connect(function(v) print("rvch", typeof(v), tostring(v.Direction)) end)
rv.Value = Ray.new(Vector3.new(1, 2, 3), Vector3.new(0, -10, 0))
print("rv1", typeof(rv.Value), tostring(rv.Value.Origin), tostring(rv.Value.Direction), rv.Value.Unit.Direction.Y, rv.Value == Ray.new(Vector3.new(1, 2, 3), Vector3.new(0, -10, 0)))
print("rverr", pcall(function() rv.Value = Vector3.new(1, 1, 1) end))
local be = Instance.new("BindableEvent") be.Event:Connect(function(r, t) print("rvev", typeof(r), tostring(r.Origin), typeof(t[1]), tostring(t[1].Direction)) end)
be:Fire(Ray.new(Vector3.new(4, 5, 6), Vector3.xAxis), { Ray.new(Vector3.zero, Vector3.zAxis) })`, 3);
check(said('rv0')[0] === 'Ray 0, 0, 0 0, 0, 0', `RayValue: a Ray, origin and direction zero (${said('rv0')[0]})`);
check(said('rv1')[0] === 'Ray 1, 2, 3 0, -10, 0 -1 true' && said('rvch')[0] === 'Ray 0, -10, 0', `set and read back a Ray; Changed passes it (${said('rv1')[0]}; ${said('rvch')[0]})`);
check(/^false .*Ray expected/.test(said('rverr')[0] || ''), `anything else: "Ray expected" (${said('rverr')[0]})`);
check(said('rvev')[0] === 'Ray 4, 5, 6 Ray 0, 0, 1', `a BindableEvent carries Rays, in a table too (${said('rvev')[0]})`);
// Content (datatypes/Content.yaml) and the ...Content properties, views of their string ones.
run(`local il = Instance.new("ImageLabel")
print("ct0", typeof(il.ImageContent), il.ImageContent.SourceType.Name, il.ImageContent.Uri)
il.ImageContent = Content.fromUri("https://x/y.png")
print("ct1", il.Image, il.ImageContent.Uri, il.ImageContent.SourceType.Name, il.ImageContent == Content.fromUri("https://x/y.png"))
il.Image = "rbxassetid://5" print("ct2", il.ImageContent.Uri, Content.fromAssetId(5) == il.ImageContent)
print("ct3", (pcall(function() il.ImageContent = "x" end)))
il.ImageContent = Content.none print("ct4", il.Image == "", il.ImageContent.SourceType.Name)
local mp = Instance.new("MeshPart") mp.TextureContent = Content.fromUri("tex.png") print("ct5", mp.TextureID, mp.MeshContent.SourceType.Name)
local fo = Content.fromObject(workspace) print("ct6", fo.SourceType.Name, fo.Object == workspace, fo.Uri)
il.ImageContent = Content.fromObject(workspace) print("ct7", il.Image == "", il.ImageContent.SourceType.Name, il.ImageContent.Object == workspace)
print("ct8", tostring(Content.fromUri("a")), typeof(Content.none), (pcall(Content.fromUri, 5)))`, 2);
check(said('ct0')[0] === 'Content None nil', `a ...Content property reads Content.none for an empty string (${said('ct0')[0]})`);
check(said('ct1')[0] === 'https://x/y.png https://x/y.png Uri true', `setting a Uri sets the string; equal Contents are equal (${said('ct1')[0]})`);
check(said('ct2')[0] === 'rbxassetid://5 true', `setting the string shows in the Content; fromAssetId (${said('ct2')[0]})`);
check(said('ct3')[0] === 'false' && said('ct4')[0] === 'true None', `a string isn't a Content; Content.none empties it (${said('ct3')[0]}; ${said('ct4')[0]})`);
check(said('ct5')[0] === 'tex.png None', `MeshPart.TextureContent is TextureID (${said('ct5')[0]})`);
check(said('ct6')[0] === 'Object true nil' && said('ct7')[0] === 'true Object true', `fromObject: SourceType Object; kept on the property, its string empty (${said('ct6')[0]}; ${said('ct7')[0]})`);
check(said('ct8')[0] === 'a Content false', `tostring, typeof, argument checks (${said('ct8')[0]})`);
// SharedTable (datatypes/SharedTable.yaml), SharedTableRegistry, and Actor messages (classes/Actor.yaml).
run(`local st = SharedTable.new({ a = 1, list = { 1, 2 } })
print("st1", typeof(st), st.a, typeof(st.list), SharedTable.size(st), SharedTable.size(st.list))
st.b = "x" st.a = nil print("st2", st.a, st.b, SharedTable.size(st))
st.c = 5 print("st3", (pcall(SharedTable.increment, st, "nope", 1)), SharedTable.increment(st, "c", 2), st.c)
SharedTable.update(st, "b", function(v) return v .. "y" end) print("st4", st.b)
local f = SharedTable.cloneAndFreeze(st) print("st5", SharedTable.isFrozen(f), f.b, SharedTable.isFrozen(st), (pcall(function() f.b = 1 end)))
local keys = {} for k in st do table.insert(keys, tostring(k)) end table.sort(keys) print("st6", table.concat(keys, ","))
print("st7", st == SharedTable.clone(st), (pcall(function() st[{}] = 1 end)), (pcall(function() st.f = function() end end)), (pcall(function() st.t = {} end)))
local deep = SharedTable.clone(st, true) print("st8", deep.list ~= st.list, SharedTable.clone(st).list == st.list)
local reg = game:GetService("SharedTableRegistry") local r1 = reg:GetSharedTable("game") r1.score = 3
print("st9", reg:GetSharedTable("game").score, reg:GetSharedTable("game") == r1) reg:SetSharedTable("game", nil) print("st10", reg:GetSharedTable("game") == r1)
local actor = Instance.new("Actor") actor.Parent = workspace
local t0 = { n = 1, sub = { 2 } }
local c = actor:BindToMessage("hit", function(t, s, n) print("msg", t.n, t.sub[1], t == t0, s == st, n) end)
actor:BindToMessageParallel("hit", function() print("msgp") end)
actor:SendMessage("hit", t0, st, 7) print("sent", typeof(c), (pcall(actor.SendMessage, actor, "hit", print)))`, 3);
check(said('st1')[0] === 'SharedTable 1 SharedTable 2 2' && said('st2')[0] === 'nil x 2', `SharedTable.new (its tables become SharedTables); set, remove, size (${said('st1')[0]}; ${said('st2')[0]})`);
check(said('st3')[0] === 'false 5 7' && said('st4')[0] === 'xy', `increment (a missing element: an error; returns the old value); update (${said('st3')[0]}; ${said('st4')[0]})`);
check(said('st5')[0] === 'true xy false false' && said('st6')[0] === 'b,c,list', `cloneAndFreeze: frozen, read-only; iteration (${said('st5')[0]}; ${said('st6')[0]})`);
check(said('st7')[0] === 'false false false false' && said('st8')[0] === 'true true', `distinct ones never equal; bad keys and values refused; deep and shallow clones (${said('st7')[0]}; ${said('st8')[0]})`);
check(said('st9')[0] === '3 true' && said('st10')[0] === 'false', `SharedTableRegistry: by name; SetSharedTable(name, nil) unregisters (${said('st9')[0]}; ${said('st10')[0]})`);
check(out.findIndex(l => l.startsWith('sent ')) < out.findIndex(l => l.startsWith('msg ')) && said('msg')[0] === '1 2 false true 7' && said('msgp').length === 1 && said('sent')[0] === 'RBXScriptConnection false', `SendMessage: later, to every callback on the topic; tables copied, a SharedTable shared; functions refused (${said('sent')[0]}; ${said('msg')[0]})`);
// Instance.fromExisting (datatypes/Instance.yaml): the class and properties, not the children, whatever Archivable.
run(`local p = Instance.new("Part") p.Name = "Orig" p.Size = Vector3.new(2, 3, 4) p.Color = Color3.new(1, 0, 0) p.Archivable = false p:SetAttribute("hp", 5)
Instance.new("Decal", p) p.Parent = workspace
local q = Instance.fromExisting(p)
print("fe", q.ClassName, q.Name, tostring(q.Size), q.Color == p.Color, q.Archivable, #q:GetChildren(), q.Parent, q:GetAttribute("hp"), p:Clone(), (pcall(Instance.fromExisting, "x")))`, 1);
check(said('fe')[0] === 'Part Orig 2, 3, 4 true false 0 nil 5 nil false', `Instance.fromExisting: class, properties, attributes; no children, no parent; Archivable false doesn't stop it (Clone does) (${said('fe')[0]})`);
// AlignOrientation's PrimaryAxis, SecondaryAxis and LookAtPosition: views of its CFrame (classes/AlignOrientation.yaml).
run(`local ao = Instance.new("AlignOrientation") local seen = {}
for _, k in { "PrimaryAxis", "SecondaryAxis", "LookAtPosition", "CFrame" } do ao:GetPropertyChangedSignal(k):Connect(function() table.insert(seen, k) end) end
print("ao1", tostring(ao.PrimaryAxis), tostring(ao.SecondaryAxis), tostring(ao.LookAtPosition))
ao.PrimaryAxis = Vector3.new(0, 0, -2) local f = function(v) return string.format("%.3f,%.3f,%.3f", v.X, v.Y, v.Z) end
print("ao2", f(ao.CFrame.RightVector), f(ao.SecondaryAxis), f(ao.CFrame.UpVector))
ao.SecondaryAxis = Vector3.new(1, 1, -1) print("ao3", f(ao.SecondaryAxis), f(ao.PrimaryAxis), f(ao.CFrame.LookVector))
ao.LookAtPosition = Vector3.new(1, 2, 3) print("ao4", tostring(ao.CFrame.Position), f(ao.PrimaryAxis))
ao.CFrame = CFrame.Angles(0, math.rad(90), 0) print("ao5", f(ao.PrimaryAxis), tostring(ao.LookAtPosition))
task.wait() table.sort(seen) print("ao6", table.concat(seen, ","))`, 2);
check(said('ao1')[0] === '1, 0, 0 0, 1, 0 0, 0, 0', `AlignOrientation: PrimaryAxis (1, 0, 0), SecondaryAxis (0, 1, 0), LookAtPosition at the origin (${said('ao1')[0]})`);
check(said('ao2')[0] === '0.000,0.000,-1.000 0.000,1.000,0.000 0.000,1.000,0.000', `PrimaryAxis set: CFrame's X column, unit; SecondaryAxis kept square to it (${said('ao2')[0]})`);
check((said('ao3')[0] || '').replace(/-0\.000/g, '0.000') === '0.707,0.707,0.000 0.000,0.000,-1.000 -0.707,0.707,0.000', `SecondaryAxis set: squared to PrimaryAxis, which stays; LookVector -(X x Y) (${said('ao3')[0]})`);
check(said('ao4')[0] === '1, 2, 3 0.000,0.000,-1.000' && said('ao5')[0] === '0.000,0.000,-1.000 0, 0, 0', `LookAtPosition is CFrame's position; a CFrame set moves the views (${said('ao4')[0]}; ${said('ao5')[0]})`);
check(/^CFrame(,CFrame)*,LookAtPosition(,LookAtPosition)*,PrimaryAxis(,PrimaryAxis)*,SecondaryAxis(,SecondaryAxis)*$/.test(said('ao6')[0] || ''), `each view fires its own changed signal (${said('ao6')[0]})`);
// Path2D and Path2DControlPoint (classes/Path2D.yaml, datatypes/Path2DControlPoint.yaml), with offsets only (no layout
// here: the parent's size is 0): a straight segment, a Bézier one worked out by hand, the methods' checks.
run(`local f = Instance.new("Frame") f.Parent = workspace local p = Instance.new("Path2D") p.Parent = f
local n = 0 p.ControlPointChanged:Connect(function() n += 1 end)
print("pd1", p.Thickness, tostring(p.Color3), p.SelectedControlPoint, p.Closed, p.ZIndex, p.Visible, p.Transparency, p:GetMaxControlPoints(), #p:GetControlPoints())
local function cp(x, y, lx, ly, rx, ry) return Path2DControlPoint.new(UDim2.fromOffset(x, y), UDim2.fromOffset(lx or 0, ly or 0), UDim2.fromOffset(rx or 0, ry or 0)) end
local e = Path2DControlPoint.new() print("pd2", typeof(e), e.Position == UDim2.new(), e == Path2DControlPoint.new(), cp(1, 2) == cp(1, 2), cp(1, 2) == cp(1, 3), (pcall(function() e.Position = UDim2.new() end)), (pcall(Path2DControlPoint.new, 5)))
print("pd3", (pcall(p.GetPositionOnCurve, p, 0.5)), p:GetLength())
p:SetControlPoints({ cp(0, 0), cp(100, 0) })
local m, tg = p:GetPositionOnCurve(0.5), p:GetTangentOnCurve(0.5)
print("pd4", p:GetLength(), m.X.Offset, m.Y.Offset, tg.X, tg.Y, tostring(p:GetBoundingRect()))
p:SetControlPoints({ cp(0, 0, 0, 0, 50, 0), cp(100, 100, 0, -50) })
local b = p:GetPositionOnCurve(0.5) print("pd5", b.X.Offset, b.Y.Offset, p:GetPositionOnCurveArcLength(0).X.Offset, p:GetPositionOnCurveArcLength(1).Y.Offset)
p:InsertControlPoint(3, cp(200, 100)) p:InsertControlPoint(9, cp(1, 1)) p:RemoveControlPoint(7) p:UpdateControlPoint(8, cp(1, 1))
print("pd6", #p:GetControlPoints(), p:GetControlPoint(3).Position.X.Offset, (pcall(p.GetControlPoint, p, 9)), (pcall(p.InsertControlPoint, p, 1, "x")))
p.SelectedControlPoint = 10 print("pd7", p.SelectedControlPoint, p.SelectedControlPointData == p:GetControlPoint(3), typeof(p.SelectedControlPointData))
local many = {} for i = 1, 101 do many[i] = cp(i, 0) end print("pd8", (pcall(p.SetControlPoints, p, many)), #p:GetControlPoints())
local q = p:Clone() print("pd9", #q:GetControlPoints(), q:GetControlPoint(3) == p:GetControlPoint(3))
p:SetControlPoints({ cp(0, 0), cp(100, 0), cp(100, 100) }) local open = p:GetLength() p.Closed = true
print("pd10", open, math.floor(p:GetLength() + 0.5))
task.wait() print("pd11", n)`, 3);
check(said('pd1')[0] === '1 0, 0, 0 1 false 1 true 0 100 0', `Path2D defaults; GetMaxControlPoints 100 (${said('pd1')[0]})`);
check(said('pd2')[0] === 'Path2DControlPoint true true true false false false', `Path2DControlPoint: new() all zero; equal by value; read-only; parts must be UDim2s (${said('pd2')[0]})`);
check(said('pd3')[0] === 'false 0' && said('pd4')[0] === '100 50 0 1 0 0, 0, 100, 0', `fewer than two points: the curve's queries error; a straight segment's length, middle, tangent, bounds (${said('pd3')[0]}; ${said('pd4')[0]})`);
check(said('pd5')[0] === '69 31 0 100', `a Bézier segment through the tangents: B(0.5) = (68.75, 31.25); arc length's ends are the ends (${said('pd5')[0]})`);
check(said('pd6')[0] === '3 200 false false' && said('pd7')[0] === '3 true Path2DControlPoint', `Insert, Remove, Update out of range only warn; GetControlPoint out of range errors; SelectedControlPoint clamped, SelectedControlPointData its point (${said('pd6')[0]}; ${said('pd7')[0]})`);
check(said('pd8')[0] === 'false 3' && said('pd9')[0] === '3 true' && said('pd10')[0] === '200 341', `more than 100 points: an error; Clone keeps the points; Closed adds the closing segment (${said('pd8')[0]}; ${said('pd9')[0]}; ${said('pd10')[0]})`);
check(said('pd11')[0] === '4', `ControlPointChanged fires once per change (two Sets, an Insert, a Set; the calls out of range change nothing) (${said('pd11')[0]})`);
check(!out.some(l => l.startsWith('ERR ')), `no script errors (${out.filter(l => l.startsWith('ERR ')).join(' | ')})`);
console.log(fails ? `${fails} FAILED` : 'ALL PASSED');
process.exit(fails ? 1 : 0);
