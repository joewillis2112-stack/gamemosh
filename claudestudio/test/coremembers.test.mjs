// DataModel, Player, ReplicatedFirst and TextService members most games call (web/datamodel.js, luau/lib_callbacks.h,
// web/luau.js), from Luau, against the creator docs (classes/DataModel.yaml, ServiceProvider.yaml, Player.yaml,
// ReplicatedFirst.yaml, TextService.yaml, TextFilterResult.yaml).
import createLuau from '../web/luau.mjs';
import { menuToggled, DataModel, Instance, V3, CF } from '../web/datamodel.js';
import { startLuau } from '../web/luau.js';

const out = [];
const dm = new DataModel();
const kicks = []; dm.hooks.kick = m => kicks.push(m);
const vm = await startLuau(createLuau, dm, (s, lvl) => out.push((lvl === 2 ? 'ERR ' : '') + s));
const pl = new Instance(dm, 'Player'); pl.props.Name = 'Ann'; pl.props.UserId = 42;
dm.setParent(pl, dm.service('Players')); dm.service('Players').props.LocalPlayer = pl;
const other = new Instance(dm, 'Player'); other.props.Name = 'Bo'; other.props.UserId = 43; dm.setParent(other, dm.service('Players'));
let t = 0, fails = 0;
const frame = (n = 1) => { for (let i = 0; i < n; i++) { t += 1 / 60; dm.stepClock(1 / 60); dm.flushDeferred(); vm.step(t); vm.flush(); } };
const check = (ok, what) => { console.log((ok ? 'ok   ' : 'FAIL ') + what); if (!ok) fails++; };
const said = tag => out.filter(l => l === tag || l.startsWith(tag + ' ')).map(l => l.slice(tag.length + 1));
const run = (src, n = 4) => { vm.run('cm', src); frame(n); };

// DataModel.
run(`game.ServiceAdded:Connect(function(s) print("added", s.ClassName) end)
print("loaded", game:IsLoaded(), typeof(game.Loaded))
print("find", game:FindService("BadgeService"), pcall(function() return game:FindService("NotAService") end))
local b = game:GetService("BadgeService")
print("find2", game:FindService("BadgeService") == b, game:getService("Players") == game.Players, game:service("Players") == game.Players)
game.Close:Connect(function() print("closing") end)
game:BindToClose(function(reason) print("bound1", reason) end)
game:BindToClose(function() task.wait() print("bound2") end)
print("btc", pcall(function() game:BindToClose(5) end))`);
check(said('loaded')[0] === 'true RBXScriptSignal', `game:IsLoaded() is true; Loaded is an event (${said('loaded')[0]})`);
check(/^nil false .*not a valid Service/.test(said('find')[0] || '') && said('find2')[0] === 'true true true', `FindService: nil until made, an error for a non-service; getService / service (${said('find')[0]})`);
check(said('added').includes('BadgeService'), `ServiceAdded fires as a service is made (${said('added')})`);
check(/^false/.test(said('btc')[0] || ''), 'BindToClose wants a function');
dm.close('DeveloperShutdown'); frame(3);
check(said('closing').length === 1 && said('bound1')[0] === 'Enum.CloseReason.DeveloperShutdown' && said('bound2').length === 1, `closing: Close fires; every BindToClose function runs with the reason (${said('bound1')}, ${said('bound2')})`);
dm.close(); frame(2);
check(said('bound1').length === 1, 'closing twice runs them once');

// Player.
const ch = new Instance(dm, 'Model'); ch.props.Name = 'Ann';
const head = new Instance(dm, 'Part'); head.props.Name = 'Head'; head.props.CFrame = new CF([0, 10, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1]); dm.setParent(head, ch);
for (const c of ['Humanoid', 'Accessory', 'BodyColors']) dm.setParent(new Instance(dm, c), ch);
dm.setParent(ch, dm.workspace); pl.props.Character = ch;
run(`local me = game.Players.LocalPlayer
print("uid", me.userId, me.UserId, me.CharacterAppearanceId, me.HasVerifiedBadge, me.ReplicationFocus)
print("dist", me:DistanceFromCharacter(Vector3.new(0, 0, 0)), game.Players.Bo:DistanceFromCharacter(Vector3.new(0, 0, 0)))
print("app", me:HasAppearanceLoaded(), me:IsVerified())
me:ClearCharacterAppearance()
print("clear", me.Character:FindFirstChildOfClass("Accessory"), me.Character:FindFirstChildOfClass("BodyColors"), me.Character:FindFirstChild("Head") ~= nil)
me:Move(Vector3.new(1, 0, 0))
print("move", me.Character.Humanoid.MoveDirection)
me:RequestStreamAroundAsync(Vector3.new(0, 0, 0)) print("streamed")
local n = 0 for _, e in { me.Chatted, me.Idled, me.OnTeleport, me.CharacterAppearanceLoaded } do if typeof(e) == "RBXScriptSignal" then n += 1 end end
print("events", n)
game.Players.PlayerRemoving:Connect(function(p) print("removing", p.Name) end)
game.Players.Bo:Kick("bye")`);
check(said('uid')[0] === '42 42 0 false nil', `userId (deprecated) is UserId; CharacterAppearanceId, HasVerifiedBadge, ReplicationFocus (${said('uid')[0]})`);
check(said('dist')[0] === '10 0', `DistanceFromCharacter: from the head; 0 with no character (${said('dist')[0]})`);
check(said('app')[0] === 'false false', `HasAppearanceLoaded before a spawn; IsVerified ("always return false in Studio") (${said('app')[0]})`);
check(said('clear')[0] === 'nil nil true', `ClearCharacterAppearance removes the accessory and BodyColors, keeps the body (${said('clear')[0]})`);
check(said('streamed').length === 1 && said('events')[0] === '4', 'RequestStreamAroundAsync yields and returns; Chatted, Idled, OnTeleport, CharacterAppearanceLoaded are events');
check(said('removing')[0] === 'Bo' && !other.parent, `kicking another player: PlayerRemoving, and they leave (${said('removing')})`);
run(`game.Players.LocalPlayer:Kick("Cheating detected") game.Players.LocalPlayer:Kick("again")`);
check(kicks.length === 1 && kicks[0] === 'Cheating detected', `kicking the local player hands the message to the page, once (${JSON.stringify(kicks)})`);
const p2 = new Instance(dm, 'Player'); p2.props.UserId = 44; dm.setParent(p2, dm.service('Players')); dm.service('Players').props.LocalPlayer = p2;
run(`game.Players.LocalPlayer:Kick(string.rep("x", 501))`);
check(kicks[1] === 'You were removed from this game.', `a message over 500 bytes gives the default notice (${kicks[1]})`);
dm.service('Players').props.LocalPlayer = pl;

// ReplicatedFirst and TextService.
run(`local RF = game:GetService("ReplicatedFirst")
RF:RemoveDefaultLoadingScreen() RF:RemoveDefaultLoadingScreen()
print("rf1", "ok", pcall(function() return RF:IsDefaultLoadingGuiRemoved() end))
local T = game:GetService("TextService")
local r = T:FilterStringAsync("hello there", 42)
print("filt", typeof(r), r.ClassName, r:GetNonChatStringForBroadcastAsync(), r:GetNonChatStringForUserAsync(42), r:GetChatForUserAsync(42) == "")
print("filtbad", pcall(function() return T:FilterStringAsync("x", 7) end))`, 10);
check(/^ok false/.test(said('rf1')[0] || ''), `RemoveDefaultLoadingScreen can be called (no default screen here); the RobloxScriptSecurity members aren't there (${said('rf1')[0]})`);
check(said('filt')[0] === 'Instance TextFilterResult hello there hello there true', `FilterStringAsync: a TextFilterResult with the text (no filter here); GetChatForUserAsync is "" (${said('filt')[0]})`);
check(/^false.*not in this server/.test(said('filtbad')[0] || ''), `FilterStringAsync from a user who isn't here errors (${said('filtbad')[0]})`);

// A LocalScript in ReplicatedFirst runs (a custom loading screen's); one in ReplicatedStorage doesn't.
const ls = new Instance(dm, 'LocalScript'); ls.props.Source = 'print("rf ran", game:IsLoaded())'; dm.setParent(ls, dm.service('ReplicatedFirst'));
const ls2 = new Instance(dm, 'LocalScript'); ls2.props.Source = 'print("rs ran")'; dm.setParent(ls2, dm.service('ReplicatedStorage'));
frame(3);
check(said('rf ran')[0] === 'true' && !said('rs ran').length, `ReplicatedFirst's LocalScripts run; ReplicatedStorage's don't (${said('rf ran')})`);

check(!out.some(l => l.startsWith('ERR ')), `no errors (${out.filter(l => l.startsWith('ERR ')).join(' | ')})`);
// Batch E (2026-12-02): GuiService (the menu's events, insets, Select), avatars by user id, HumanoidDescription's whole
// property set, accessories and emotes, bans, Model's streaming settings.
dm.hooks.viewport = () => [1000, 600];
run(`local G = game:GetService("GuiService")
G.MenuOpened:Connect(function() print("menu", "opened", G.MenuIsOpen) end)
G.MenuClosed:Connect(function() print("menu", "closed", G.MenuIsOpen) end)
print("gs", G.PreferredTextSize, G.TouchControlsEnabled, G.ViewportDisplaySize, tostring(G:GetInsetArea(Enum.ScreenInsets.CoreUISafeInsets)), tostring(G:GetInsetArea(Enum.ScreenInsets.None)), pcall(function() G.TopbarInset = Rect.new() end))
local sg = Instance.new("ScreenGui") local f = Instance.new("Frame", sg) local b = Instance.new("TextButton", f) b.Selectable = true
G:Select(sg)
print("sel", G.SelectedObject == b)`);
menuToggled(dm, true); frame(2); menuToggled(dm, false); frame(2); menuToggled(dm, false); frame(2);
check(said('menu').join('|') === 'opened true|closed false', `MenuOpened / MenuClosed follow the menu, MenuIsOpen with them; closing twice fires once (${said('menu').join('|')})`);
check(/^Enum\.PreferredTextSize\.Medium true Enum\.DisplaySize\.Medium 0, 58, 1000, 600 0, 0, 1000, 600 false/.test(said('gs')[0] || ''), `GuiService: PreferredTextSize, TouchControlsEnabled, ViewportDisplaySize, GetInsetArea; TopbarInset read-only (${said('gs')[0]})`);
check(said('sel')[0] === 'true', 'GuiService:Select picks a selectable GuiObject under the parent');
run(`local P = game:GetService("Players")
local d = P:GetHumanoidDescriptionFromUserIdAsync(P.LocalPlayer.UserId)
local other = P:GetHumanoidDescriptionFromUserIdAsync(987654)
print("hd", d.ClassName, d.HeadScale, other.TorsoColor == Color3.new(0.156863, 0.498039, 0.278431) or tostring(other.TorsoColor), pcall(P.GetHumanoidDescriptionFromOutfitIdAsync, P, 5))
local m = P:CreateHumanoidModelFromUserIdAsync(987654)
print("model", m.ClassName, m:FindFirstChildOfClass("Humanoid").RigType)
local info = P:GetCharacterAppearanceInfoAsync(987654)
print("info", info.playerAvatarType, info.scales.height, info.bodyColors.torsoColorId, #info.assets, typeof(info.bodyColor3s.headColor))
local fr = P:GetFriendsAsync(P.LocalPlayer.UserId)
print("friends", #fr:GetCurrentPage(), fr.IsFinished, fr.ClassName, P.BanningEnabled, pcall(P.BanAsync, P, {}))`, 8);
check(/^HumanoidDescription 1 true false .*outfit 5 not found/.test(said('hd')[0] || ''), `GetHumanoidDescriptionFromUserIdAsync: a description (default colours for someone not here); no outfits (${said('hd')[0]})`);
check(said('model')[0] === 'Model Enum.HumanoidRigType.R15', `CreateHumanoidModelFromUserIdAsync: an R15 rig (${said('model')[0]})`);
check(said('info')[0] === 'R15 1 28 0 string', `GetCharacterAppearanceInfoAsync: the documented dictionary (${said('info')[0]})`);
check(/^0 true FriendPages true false .*not here/.test(said('friends')[0] || ''), `GetFriendsAsync: an empty page (FriendPages); bans only on Roblox servers (${said('friends')[0]})`);
run(`local d = Instance.new("HumanoidDescription")
d.HatAccessory = "111,222" d.Shirt = 333 d.WalkAnimation = 444
d:SetAccessories({ { AssetId = 5, AccessoryType = Enum.AccessoryType.Jacket, Order = 1 }, { AssetId = 6, AccessoryType = Enum.AccessoryType.Back } }, true)
local all, layered = d:GetAccessories(true), d:GetAccessories(false)
print("acc", #layered, layered[1].AssetId, layered[1].AccessoryType, layered[1].Order, #all, d.BackAccessory, d.HatAccessory, d.Shirt, d.WalkAnimation, d.AccessoryBlob ~= "[]")
local fired = 0 d.EmotesChanged:Connect(function() fired += 1 end)
d:AddEmote("Salute", 3360689775) d:AddEmote("Salute", 1) d:SetEmotes({ Agree = { 4849487550 }, Salute = { 3360689775 } }) d:RemoveEmote("Nope") d:RemoveEmote("Agree")
d:SetEquippedEmotes({ "Salute" })
local eq = d:GetEquippedEmotes()
task.wait()
print("emo", #d:GetEmotes().Salute, d:GetEmotes().Agree, eq[1].Name, eq[1].Slot, fired)
local mdl = Instance.new("Model")
print("model2", mdl.LevelOfDetail, mdl.ModelStreamingMode)`);
check(said('acc')[0] === '1 5 Enum.AccessoryType.Jacket 1 2 6  333 444 true', `HumanoidDescription accessories: layered in AccessoryBlob, rigid by kind (SetAccessories replaces the rigid ones it's given) (${said('acc')[0]})`);
check(said('emo')[0] === '1 nil Salute 1 4', `emotes: Add, Set, Remove (a missing name fires nothing), equipped by slot (${said('emo')[0]})`);
check(said('model2')[0] === 'Enum.ModelLevelOfDetail.Automatic Enum.ModelStreamingMode.Default', `Model's streaming settings (${said('model2')[0]})`);
// BasePart.Rotation: the turn as XYZ Euler degrees (CFrame.Angles / ToEulerAnglesXYZ), read and written; Orientation
// (YXZ) follows; not saved in a place file.
run(`local p = Instance.new("Part") p.Parent = workspace
p.Rotation = Vector3.new(30, 45, 60)
local want = CFrame.Angles(math.rad(30), math.rad(45), math.rad(60))
local d = 0 for i, v in { p.CFrame:GetComponents() } do if i > 3 then d = math.max(d, math.abs(v - select(i, want:GetComponents()))) end end
local o = p.Orientation
p.CFrame = CFrame.new(1, 2, 3) * CFrame.Angles(math.rad(-20), math.rad(10), math.rad(100))
local r = p.Rotation
local spin = 0 local changed = 0 p:GetPropertyChangedSignal("Orientation"):Connect(function() changed += 1 end)
p.Rotation = p.Rotation + Vector3.new(0, 5, 0)
print("rot", d < 1e-5, math.abs(o.Y - 45) > 1, string.format("%.3f %.3f %.3f", r.X, r.Y, r.Z), p.Position == Vector3.new(1, 2, 3))
task.wait()
print("rot2", changed, string.format("%.3f", p.Rotation.Y))`);
check(/^true true -20\.000 10\.000 100\.000 true$/.test(said('rot')[0] || ''), `BasePart.Rotation: XYZ Euler degrees as CFrame.Angles, Orientation (YXZ) different; read back from a CFrame; the position kept (${said('rot')[0]})`);
check(said('rot2')[0] === '1 15.000', `setting Rotation moves the part (its Orientation changes) (${said('rot2')[0]})`);
// Roblox's class tree (the API dump): the abstract classes between Instance and the ones scripts make.
run(`print("tree", Instance.new("Part"):IsA("PVInstance"), Instance.new("Part"):IsA("FormFactorPart"), Instance.new("TrussPart"):IsA("FormFactorPart"),
  workspace:IsA("WorldRoot"), workspace.CurrentCamera:IsA("PVInstance"), Instance.new("TextLabel"):IsA("GuiLabel"), Instance.new("Frame"):IsA("GuiBase"),
  Instance.new("UISizeConstraint"):IsA("UIConstraint"), Instance.new("Texture"):IsA("FaceInstance"), game:IsA("ServiceProvider"),
  game.StarterGui:IsA("BasePlayerGui"), Instance.new("SurfaceGui"):IsA("SurfaceGuiBase"), Instance.new("BodyColors"):IsA("CharacterAppearance"),
  (pcall(Instance.new, "PVInstance")))`);
check(said('tree')[0] === 'true true false true true true true true true true true true true false', `the abstract classes answer IsA as Roblox's (${said('tree')[0]})`);
// Small members: Lighting:GetMoonPhase ("always return 0.75"), Attachment:GetConstraints, Motor:SetDesiredAngle, Camera's pivot.
run(`local a = Instance.new("Attachment") local r = Instance.new("RopeConstraint") r.Attachment1 = a local h = Instance.new("HingeConstraint") h.Attachment0 = a
local snap = a:GetConstraints() h.Attachment0 = nil
local m = Instance.new("Motor6D") m:SetDesiredAngle(1.5)
local cam = workspace.CurrentCamera cam.CameraType = Enum.CameraType.Scriptable cam:PivotTo(CFrame.new(1, 2, 3))
print("small", game.Lighting:GetMoonPhase(), #snap, snap[1].ClassName, #a:GetConstraints(), m.DesiredAngle, cam.CFrame.Position == Vector3.new(1, 2, 3), cam:GetPivot() == cam.CFrame)`);
check(said('small')[0] === '0.75 2 RopeConstraint 1 1.5 true true', `GetMoonPhase, GetConstraints (a snapshot), SetDesiredAngle, Camera:PivotTo / GetPivot (${said('small')[0]})`);
// TweenService:SmoothDamp: a critically damped spring for numbers, Vector2/3 and CFrames (position and turn alike).
run(`local TS = game:GetService("TweenService")
local x, v = 0, 0
for i = 1, 60 do x, v = TS:SmoothDamp(x, 10, v, 0.3, nil, 1/60) end
local p, pv = Vector3.zero, Vector3.zero
for i = 1, 30 do p, pv = TS:SmoothDamp(p, Vector3.new(10, 0, 0), pv, 0.3, 5, 1/60) end
local goal = CFrame.new(0, 5, 0) * CFrame.Angles(0, math.rad(90), 0)
local c, cv = CFrame.new(), CFrame.identity
for i = 1, 6 do c, cv = TS:SmoothDamp(c, goal, cv, 0.25, nil, 1/60) end
local early = c.Position.Y / 5 - math.deg(select(2, c:ToOrientation())) / 90
for i = 1, 120 do c, cv = TS:SmoothDamp(c, goal, cv, 0.25, nil, 1/60) end
local v2 = TS:SmoothDamp(Vector2.zero, Vector2.one, Vector2.zero, 0.1)
print("sd", string.format("%.3f %.3f %.3f %.6f %.3f %.3f", x, p.X, pv.X, early, c.Position.Y, math.deg(select(2, c:ToOrientation()))), typeof(v2), (pcall(TS.SmoothDamp, TS, 1, Vector3.zero, 0, 1)))`);
check(said('sd')[0] === '9.902 2.073 4.858 0.000000 5.000 90.000 Vector2 false', `SmoothDamp: eases in; maxSpeed holds it back; a CFrame's turn keeps pace with its position and arrives; types must match (${said('sd')[0]})`);
// TextService:GetTextBoundsAsync with a GetTextBoundsParams (defaults: the API dump's); the page measures with its fonts
// (runtime/gui.js), here the plain stand-in: it lays out per line, breaks nothing without a Width, leaves out rich tags.
run(`local TS = game:GetService("TextService")
local p = Instance.new("GetTextBoundsParams")
local d = string.format("%s %d %d %s %s", p.Text, p.Size, p.Width, tostring(p.RichText), typeof(p.Font))
p.Text = "ab\\ncdef" p.Size = 10
local b = TS:GetTextBoundsAsync(p)
p.Text = "<b>ab</b>" p.RichText = true
print("tb", d, b.X, b.Y, TS:GetTextBoundsAsync(p).X, (pcall(TS.GetTextBoundsAsync, TS, Instance.new("Part"))))`);
check(said('tb')[0] === ' 20 0 false Font 20 20 10 false', `GetTextBoundsParams defaults; GetTextBoundsAsync measures lines, drops rich tags, wants params (${said('tb')[0]})`);
// BasePart's torque and angular acceleration (τ = I·α + ω × (I·ω)): a 2 x 4 x 6 block of density 1 (Plastic is 0.7).
run(`local p = Instance.new("Part") p.Size = Vector3.new(2, 4, 6) p.CustomPhysicalProperties = PhysicalProperties.new(1, 0.3, 0.5) p.Position = Vector3.new(0, 50, 0) p.Parent = workspace
local m = p.Mass
local t = p:AngularAccelerationToTorque(Vector3.new(1, 1, 1))
local a = p:TorqueToAngularAcceleration(t)
local g = p:AngularAccelerationToTorque(Vector3.zero, Vector3.new(0, 1, 1))
local q = Instance.new("Part") q.Size = Vector3.new(2, 2, 2) q.Anchored = true q.Parent = workspace
local off = Instance.new("Part") off.Size = Vector3.new(1, 1, 1)
print("inertia", m, string.format("%.3f %.3f %.3f", t.X, t.Y, t.Z), string.format("%.3f %.3f %.3f", a.X, a.Y, a.Z), string.format("%.3f %.3f %.3f", g.X, g.Y, g.Z),
  q:AngularAccelerationToTorque(Vector3.one).X, q:TorqueToAngularAcceleration(Vector3.one).X, off:AngularAccelerationToTorque(Vector3.one).Y)`);
check(said('inertia')[0] === '48 208.000 160.000 80.000 1.000 1.000 1.000 -80.000 0.000 0.000 inf 0 inf', `AngularAccelerationToTorque: I·α (block: m(y²+z²)/12 ...); TorqueToAngularAcceleration undoes it; ω × (I·ω); anchored or outside the Workspace (${said('inertia')[0]})`);
// Model persistent players, AnimationClip.Length, GetRelativeVelocityAtFloor (no runtime: the floor is still), ScrollingFrame velocity.
run(`local m = Instance.new("Model") m:AddPersistentPlayer(game.Players.LocalPlayer)
local n1 = #m:GetPersistentPlayers() m:RemovePersistentPlayer(game.Players.LocalPlayer)
local ks = Instance.new("KeyframeSequence") for _, tm in { 0, 0.4, 1.25 } do local k = Instance.new("Keyframe") k.Time = tm k.Parent = ks end
local sf = Instance.new("ScrollingFrame")
print("misc2", n1, #m:GetPersistentPlayers(), ks.Length, (pcall(function() ks.Length = 3 end)), sf:GetScrollVelocity() == Vector2.zero, game:GetService("TextService"):GetTextSizeOffsetAsync(18, Font.fromEnum(Enum.Font.Arial)))`, 6);
check(said('misc2')[0] === '1 0 1.25 false true 0', `persistent players; AnimationClip.Length (read-only); GetScrollVelocity; GetTextSizeOffsetAsync (${said('misc2')[0]})`);
// Small members: defaults and read-only views (rbx-dom's defaults where the dump leaves them out).
run(`local SS = game:GetService("SoundService")
SS:SetListener(Enum.ListenerType.CFrame, CFrame.new(1, 2, 3))
local lt, lv = SS:GetListener()
local a0 = Instance.new("Attachment") a0.CFrame = CFrame.Angles(0, 0, math.rad(90)) local p0 = Instance.new("Part") p0.Anchored = true p0.Parent = workspace a0.Parent = p0
local cyl = Instance.new("CylindricalConstraint") cyl.Attachment0 = a0 cyl.InclinationAngle = 90
local an = Instance.new("Animator") local anim = Instance.new("Animation") anim.AnimationId = "studio://none" local tr = an:LoadAnimation(anim)
local g = game:GetService("UserInputService"):GetDeviceGravity()
local hum = Instance.new("Humanoid") local d = Instance.new("HumanoidDescription") d:AddEmote("Wave", 123) d.Parent = hum
print("small2", game.StarterGui.ScreenOrientation, game.StarterGui.ShowDevelopmentGui, game.StarterPlayer.CreateDefaultPlayerModule, game.StarterPlayer.LuaCharacterController,
  Instance.new("Part").ResizeIncrement, Instance.new("TrussPart").ResizeIncrement, Instance.new("Frame").InputSink, Instance.new("TextButton").InputSink,
  lt, lv == CFrame.new(1, 2, 3), SS.ListenerType, SS.ListenerCFrame.Position, string.format("%.2f %.2f %.2f", cyl.WorldRotationAxis.X, cyl.WorldRotationAxis.Y, cyl.WorldRotationAxis.Z),
  an:GetTrackByAnimationId("studio://none") == tr, an:GetTrackByAnimationId("x"), g.UserInputType, hum:PlayEmoteAsync("Wave"), (pcall(hum.PlayEmoteAsync, hum, "Dance")))`, 6);
check(said('small2')[0] === 'Enum.ScreenOrientation.LandscapeSensor true true Enum.CharacterControlMode.Default 1 2 Enum.InputSink.None Enum.InputSink.Activate Enum.ListenerType.CFrame true Enum.ListenerType.CFrame 1, 2, 3 -1.00 0.00 0.00 true nil Enum.UserInputType.Gyro false false', `StarterGui, StarterPlayer, ResizeIncrement, InputSink defaults; SetListener and the listener properties; WorldRotationAxis; GetTrackByAnimationId; device gravity; PlayEmoteAsync (${said('small2')[0]})`);
console.log(fails ? `${fails} FAILED` : 'ALL PASSED');
process.exit(fails ? 1 : 0);
