// User (datatypes/User.yaml, players/users.md; luau/lib_raycast.h) and Player.User; the deprecated lower-case
// Vector3.max / min / fromNormalId / fromAxis and Vector2.max / min, BrickColor.New / Random (luau/more_types.h,
// gui_types.h); debug.dumpcodesize erroring outside the Command Bar (more_globals.h).
import createLuau from '../web/luau.mjs';
import { DataModel, Instance } from '../web/datamodel.js';
import { startLuau } from '../web/luau.js';

let fails = 0;
const check = (ok, what) => { console.log((ok ? 'ok   ' : 'FAIL ') + what); if (!ok) fails++; };
const out = [];
const dm = new DataModel();
const vm = await startLuau(createLuau, dm, (s, lvl) => out.push((lvl === 2 ? 'ERR ' : '') + s));
const said = tag => { const l = out.filter(x => x.startsWith(tag + ' ')).pop(); return l === undefined ? undefined : l.slice(tag.length + 1); };
const run = src => { vm.run('u', src); vm.flush(); };
const player = new Instance(dm, 'Player'); player.props.Name = 'Player1'; player.props.UserId = 4242; dm.setParent(player, dm.service('Players'));

run(`
local function err(f, ...) local ok, e = pcall(f, ...) return ok and "no error" or tostring(e) end
local p = game.Players.Player1
local u = p.User
print("player", typeof(u), u.Id, u.DomainType, u.DomainId == game.GameId, u.Id == p.UserId, err(function() p.User = u end))
local s = u:ToString()
local back = User.fromString(s)
print("string", typeof(s), s:match("^[%w%._%-]+$") ~= nil, back == u, back.Id, tostring(u) == s, rawequal(back, u))
local f = User.fromId(123)
print("fromId", f.Id, f.DomainType, f == User.fromId(123), f == User.fromId(124), err(User.fromId, 0), err(User.fromId, 1.5), err(User.fromId, "1"))
print("bad", err(User.fromString, "nope"), err(User.fromString, "9.1.2"), err(function() return u.Nope end), err(function() u.Id = 1 end), err(u.ToString, 5))
local workspaceUser = Instance.new("Folder") workspaceUser.Name = "User" workspaceUser.Parent = workspace
print("child", workspace.User == workspaceUser)

local a, b, c = Vector3.new(1, 5, -2), Vector3.new(3, 0, 4), Vector3.new(-1, 9, 0)
print("vmax", Vector3.max(a, b, c), Vector3.min(a, b, c), Vector3.max(a) == a, Vector3.fromNormalId(Enum.NormalId.Top), Vector3.fromAxis(Enum.Axis.Z), Vector3.fromNormalId(Enum.NormalId.Front) == Vector3.FromNormalId(Enum.NormalId.Front))
print("v2max", Vector2.max(Vector2.new(1, 5), Vector2.new(3, 0)), Vector2.min(Vector2.new(1, 5), Vector2.new(3, 0), Vector2.new(-2, 7)))
print("brick", BrickColor.New("Bright red") == BrickColor.new("Bright red"), BrickColor.New(21).Name, typeof(BrickColor.Random()))
print("dump", err(debug.dumpcodesize))
`);
const errs = out.filter(l => l.startsWith('ERR'));
check(!errs.length, 'the script ran (' + errs.join(' / ') + ')');
check(/^User 4242 Enum\.DomainType\.Experience true true .*/.test(said('player') || '') && /(read only|cannot be assigned|Unable to assign)/.test(said('player')), `Player.User: the UserId in the Experience domain of game.GameId, read only (${said('player')})`);
check(said('string') === 'string true true 4242 true false', `ToString is URL-safe and fromString gives an equal User back (${said('string')})`);
const fi = said('fromId') || '';
check(/^123 Enum\.DomainType\.Experience true false /.test(fi) && (fi.match(/whole number/g) || []).length === 3, `fromId: a whole number above zero, equal by value (${fi})`);
const bd = said('bad') || '';
check((bd.match(/isn't a User's string/g) || []).length === 2 && /Nope is not a valid member of User/.test(bd) && /cannot be assigned/.test(bd) && /Expected ':' not '.'/.test(bd), `fromString refuses other strings; members (${bd})`);
check(said('child') === 'true', `a child named User is still found on anything but a Player (${said('child')})`);
check(said('vmax') === '3, 9, 4 -1, 0, -2 true 0, 1, 0 0, 0, 1 true', `Vector3.max, min, fromNormalId, fromAxis (${said('vmax')})`);
check(said('v2max') === '3, 5 -2, 0', `Vector2.max, min (${said('v2max')})`);
check(said('brick') === 'true Bright red BrickColor', `BrickColor.New, Random (${said('brick')})`);
check(/only available in the Command Bar/.test(said('dump') || ''), `debug.dumpcodesize errors outside the Command Bar (${said('dump')})`);
console.log(fails ? `FAILED (${fails})` : 'PASS');
process.exit(fails ? 1 : 0);
