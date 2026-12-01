// DataModel, Player, ReplicatedFirst and TextService members most games call (web/datamodel.js, luau/lib_callbacks.h,
// web/luau.js), from Luau, against the creator docs (classes/DataModel.yaml, ServiceProvider.yaml, Player.yaml,
// ReplicatedFirst.yaml, TextService.yaml, TextFilterResult.yaml).
import createLuau from '../web/luau.mjs';
import { DataModel, Instance, V3, CF } from '../web/datamodel.js';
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
console.log(fails ? `${fails} FAILED` : 'ALL PASSED');
process.exit(fails ? 1 : 0);
