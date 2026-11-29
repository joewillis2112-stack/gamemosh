// Attributes, tags and CollectionService, Debris, Teams (web/datamodel.js), from Luau, against the creator docs
// (classes/Instance.yaml, CollectionService.yaml, Debris.yaml, Teams.yaml, Team.yaml); and both kept by place files.
import createLuau from '../web/luau.mjs';
import { DataModel, Instance } from '../web/datamodel.js';
import { startLuau } from '../web/luau.js';
import { savePlace, loadPlace } from '../web/placefile.js';

const out = [];
const dm = new DataModel();
const vm = await startLuau(createLuau, dm, (s, lvl) => out.push((lvl === 2 ? 'ERR ' : lvl === 1 ? 'WARN ' : '') + s));
let t = 0, fails = 0;
const step = (n = 1, dt = 1 / 60) => { for (let i = 0; i < n; i++) { t += dt; dm.stepClock(dt); vm.step(t); } };
const check = (ok, what) => { console.log((ok ? 'ok   ' : 'FAIL ') + what); if (!ok) fails++; };
const said = tag => out.filter(l => l === tag || l.startsWith(tag + ' ')).map(l => l.slice(tag.length + 1));

vm.run('attrs', `
local p = Instance.new("Part"); p.Name = "Box"; p.Parent = workspace
local n = 0
p.AttributeChanged:Connect(function(name) table.insert(_G.ac, name) end)
p:GetAttributeChangedSignal("Speed"):Connect(function() n += 1 end)
_G.ac = {}
p:SetAttribute("Speed", 16)
p:SetAttribute("Speed", 16) -- (the same value: no change)
p:SetAttribute("Home", Vector3.new(1, 2, 3))
p:SetAttribute("Mat", Enum.Material.Neon)
p:SetAttribute("Tint", BrickColor.new("Bright red"))
p:SetAttribute("On", true)
print("get", p:GetAttribute("Speed"), p:GetAttribute("Home").Y, p:GetAttribute("Mat") == Enum.Material.Neon, p:GetAttribute("Tint").Name, p:GetAttribute("On"), p:GetAttribute("Nope"))
local all = p:GetAttributes(); local keys = {} for k in pairs(all) do table.insert(keys, k) end table.sort(keys)
print("all", table.concat(keys, ","))
p:SetAttribute("On", nil)
print("removed", p:GetAttribute("On"), all.On) -- (GetAttributes gave a copy)
print("badname", pcall(function() p:SetAttribute("has space", 1) end))
print("rbx", pcall(function() p:SetAttribute("RBXThing", 1) end))
print("badtype", pcall(function() p:SetAttribute("T", {}) end))
task.defer(function() print("changed", n, table.concat(_G.ac, ",")) end)
local c = p:Clone()
print("clone", c:GetAttribute("Speed"), c:GetAttribute("Home").Z)
`);
step(2);
check(said('get')[0] === '16 2 true Bright red true nil', `Get/SetAttribute keep numbers, Vector3, EnumItem, BrickColor, booleans; unset is nil (${said('get')[0]})`);
check(said('all')[0] === 'Home,Mat,Speed,Tint' || said('all')[0] === 'Home,Mat,On,Speed,Tint', `GetAttributes lists them (${said('all')[0]})`);
check(said('removed')[0] === 'nil true', `SetAttribute(name, nil) removes it; GetAttributes' table is a copy (${said('removed')[0]})`);
check(/^false/.test(said('badname')[0] || '') && /^false/.test(said('rbx')[0] || '') && /^false.*table is not a supported attribute type/.test(said('badtype')[0] || ''), 'bad names (a space, RBX...) and a table value error');
check(said('changed')[0] === '1 Speed,Home,Mat,Tint,On,On', `AttributeChanged per change (not for the same value); GetAttributeChangedSignal("Speed") once (${said('changed')[0]})`);
check(said('clone')[0] === '16 3', 'Clone keeps the attributes');

vm.run('tags', `
local CS = game:GetService("CollectionService")
_G.tv = {}
local function log(s) table.insert(_G.tv, s) end
CS:GetInstanceAddedSignal("Lava"):Connect(function(i) log("add:" .. i.Name) end)
CS:GetInstanceRemovedSignal("Lava"):Connect(function(i) log("rem:" .. i.Name) end)
CS.TagAdded:Connect(function(t) log("tagadded:" .. t) end)
CS.TagRemoved:Connect(function(t) log("tagremoved:" .. t) end)
local a = Instance.new("Part"); a.Name = "A"; a:AddTag("Lava")    -- (not in the game yet: no signal)
local b = Instance.new("Part"); b.Name = "B"; b.Parent = workspace
print("pre", #CS:GetTagged("Lava"), a:HasTag("Lava"), table.concat(a:GetTags(), ","))
a.Parent = workspace           -- enters: added, and the tag is in use
CS:AddTag(b, "Lava")           -- tagged in the game: added
b:AddTag("Lava")               -- (again: nothing)
print("mid", #CS:GetTagged("Lava"), CS:HasTag(b, "Lava"), table.concat(CS:GetAllTags(), ","))
b:RemoveTag("Lava")            -- removed
a:Destroy()                    -- leaves: removed, and the tag is gone
print("post", #CS:GetTagged("Lava"), #CS:GetAllTags())
`);
step(2);
check(said('pre')[0] === '0 true Lava', `a tagged part outside the game: HasTag, GetTags, but not GetTagged (${said('pre')[0]})`);
check(said('mid')[0] === '2 true Lava', `in the game: GetTagged 2, CollectionService:HasTag, GetAllTags (${said('mid')[0]})`);
check(said('post')[0] === '0 0', `after RemoveTag and Destroy: none (${said('post')[0]})`);
vm.run('tv', `print("tv", table.concat(_G.tv, " "))`);
check(said('tv')[0] === 'tagadded:Lava add:A add:B rem:B rem:A tagremoved:Lava', `the signals: TagAdded once, added on entering and tagging, removed on untagging and leaving, TagRemoved with the last (${said('tv')[0]})`);

vm.run('debris', `
local D = game:GetService("Debris")
local s = Instance.new("Part"); s.Name = "Short"; s.Parent = workspace; D:AddItem(s, 0.5)
local l = Instance.new("Part"); l.Name = "Long"; l.Parent = workspace; D:AddItem(l)
print("debris0", workspace:FindFirstChild("Short") ~= nil)
`);
step(36);
vm.run('d1', `print("debris1", workspace:FindFirstChild("Short") ~= nil, workspace:FindFirstChild("Long") ~= nil)`);
step(10, 1);
vm.run('d2', `print("debris2", workspace:FindFirstChild("Long") ~= nil)`);
check(said('debris0')[0] === 'true' && said('debris1')[0] === 'false true' && said('debris2')[0] === 'false', 'Debris: AddItem(item, 0.5) gone after 0.6 s, the default 10 s one later');

// Teams: players are made as the runtime makes them (they aren't creatable from scripts).
vm.run('teams', `
local Teams = game:GetService("Teams")
local red = Instance.new("Team"); red.Name = "Red"; red.TeamColor = BrickColor.new("Bright red"); red.Parent = Teams
local blue = Instance.new("Team"); blue.Name = "Blue"; blue.TeamColor = BrickColor.new("Bright blue"); blue.Parent = Teams
_G.te = {}
for _, t in ipairs({ red, blue }) do
  t.PlayerAdded:Connect(function(p) table.insert(_G.te, t.Name .. "+" .. p.Name) end)
  t.PlayerRemoved:Connect(function(p) table.insert(_G.te, t.Name .. "-" .. p.Name) end)
end
`);
const join = name => { const p = new Instance(dm, 'Player'); p.props.Name = name; dm.setParent(p, dm.service('Players')); dm.autoAssignTeam(p); return p; };
join('P1'); join('P2'); join('P3');
step(2);
vm.run('t2', `
local Teams = game:GetService("Teams")
local function names(t) local o = {} for _, p in ipairs(t:GetPlayers()) do table.insert(o, p.Name) end table.sort(o) return table.concat(o, ",") end
print("auto", names(Teams.Red), names(Teams.Blue), #Teams:GetTeams())
local P3 = game.Players.P3
P3.TeamColor = BrickColor.new("Bright blue")
print("bycolor", P3.Team.Name, P3.Neutral, names(Teams.Blue))
P3.Neutral = true
print("neutral", P3.Team.Name, P3.TeamColor.Name, names(Teams.Blue))
game.Players.P2.Team = Teams.Red
print("byteam", game.Players.P2.TeamColor.Name, names(Teams.Red))
P3.TeamColor = BrickColor.new("Bright red") -- (a neutral player given a team's colour joins it)
print("rejoin", P3.Team.Name, P3.Neutral)
P3.TeamColor = BrickColor.new("Lime green") -- (no team has it)
print("noteam", P3.Team, P3.Neutral)
`);
step(2);
vm.run('t3', `print("te", table.concat(_G.te, " "))`);
check(said('auto')[0] === 'P1,P3 P2 2', `joining players go to the AutoAssignable team with the fewest (${said('auto')[0]})`);
check(said('bycolor')[0] === 'Blue false P2,P3' && said('neutral')[0] === 'Blue Bright blue P2', `TeamColor moves a player to that colour's team; Neutral takes it off without changing Team or TeamColor (${said('bycolor')[0]} / ${said('neutral')[0]})`);
check(said('byteam')[0] === 'Bright red P1,P2', `Team sets TeamColor (${said('byteam')[0]})`);
check(said('rejoin')[0] === 'Red false' && said('noteam')[0] === 'nil true', `a neutral player given a team's TeamColor joins it; a colour no team has: no team, Neutral (${said('rejoin')[0]} / ${said('noteam')[0]})`);
check(said('te')[0] === 'Red+P1 Blue+P2 Red+P3 Red-P3 Blue+P3 Blue-P3 Blue-P2 Red+P2 Red+P3 Red-P3', `PlayerAdded / PlayerRemoved as membership changes (${said('te')[0]})`);

// Place files keep attributes and tags.
vm.run('save', `local f = Instance.new("Folder"); f.Name = "Saved"; f.Parent = workspace; f:SetAttribute("Level", 3); f:SetAttribute("Where", CFrame.new(1, 2, 3)); f:SetAttribute("Kind", Enum.Material.Wood); f:AddTag("Keep")`);
const file = JSON.parse(JSON.stringify(savePlace(dm)));
const dm2 = new DataModel(); loadPlace(dm2, file);
const f2 = dm2.workspace.children.find(c => c.props.Name === 'Saved');
check(f2 && f2.attributes.get('Level') === 3 && f2.attributes.get('Where').y === 2 && f2.attributes.get('Kind').name === 'Wood' && f2.tags.has('Keep') && dm2.service('Teams').children.length === 2,
  'a place file keeps attributes (number, CFrame, EnumItem), tags and Teams');
const errs = out.filter(l => l.startsWith('ERR '));
check(errs.length === 0, `no script errors (${errs.join(' / ').slice(0, 300)})`);
console.log(fails ? `FAIL (${fails})` : 'PASS');
process.exit(fails ? 1 : 0);
