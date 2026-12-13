// ContentProvider (web/datamodel.js, luau/lib_callbacks.h PreloadAsync; classes/ContentProvider.yaml), from Luau:
// - PreloadAsync yields until every asset the list links to has loaded: an Instance's content properties and its
//   descendants', strings as content ids; SurfaceAppearance skipped; the callback once per asset with its final
//   AssetFetchStatus; a failed one warns and fires AssetFetchFailed, and the method doesn't error;
// - GetAssetFetchStatus (None, Loading, Success, Failure), GetAssetFetchStatusChangedSignal, RequestQueueSize;
// - an asset loaded already isn't fetched again; a bad callback is an error.
import createLuau from '../web/luau.mjs';
import { DataModel } from '../web/datamodel.js';
import { startLuau } from '../web/luau.js';

const out = [];
const dm = new DataModel();
const fetched = [], pending = new Map();
dm.hooks.fetchAsset = id => { fetched.push(id); return new Promise(res => pending.set(id, res)); };
const vm = await startLuau(createLuau, dm, (s, lvl) => out.push((lvl === 2 ? 'ERR ' : lvl === 1 ? 'WARN ' : '') + s));
let t = 0, fails = 0;
const frame = (n = 1) => { for (let i = 0; i < n; i++) { t += 1 / 60; dm.stepClock(1 / 60); dm.flushDeferred(); vm.step(t); vm.flush(); } };
const tick = () => new Promise(r => setTimeout(r, 0));
const check = (ok, what) => { console.log((ok ? 'ok   ' : 'FAIL ') + what); if (!ok) fails++; };
const said = tag => out.filter(l => l === tag || l.startsWith(tag + ' ')).map(l => l.slice(tag.length + 1));
const last = tag => said(tag).pop();
const errs = () => out.filter(l => l.startsWith('ERR '));
const release = async (id, ok) => { pending.get(id)(ok); pending.delete(id); await tick(); frame(2); };

vm.run('setup', `local CP = game:GetService("ContentProvider")
local f = Instance.new("Folder") f.Name = "Stuff" f.Parent = workspace
local il = Instance.new("ImageLabel") il.Image = "assets/ui/a.png" il.Parent = f
local s = Instance.new("Sound") s.SoundId = "rbxassetid://5" s.Parent = f
local p = Instance.new("Part") p.Parent = f
local d = Instance.new("Decal") d.Texture = "assets/ui/b.png" d.Parent = p
local sa = Instance.new("SurfaceAppearance") sa.ColorMap = "assets/ui/sa.png" sa.Parent = p
CP.AssetFetchFailed:Connect(function(id) print("failed", id) end)
CP:GetAssetFetchStatusChangedSignal("assets/ui/a.png"):Connect(function(st) print("chg", st.Name) end)
print("st0", CP:GetAssetFetchStatus("assets/ui/a.png"))
task.spawn(function()
  local got = {}
  CP:PreloadAsync({ f, "assets/ui/extra.png" }, function(id, st) table.insert(got, id .. "=" .. st.Name) end)
  print("order", table.concat(got, ","))
  print("done", CP.RequestQueueSize)
end)
print("q", CP.RequestQueueSize, CP:GetAssetFetchStatus("assets/ui/a.png"))`);
frame(2);
check(last('st0') === 'Enum.AssetFetchStatus.None', `before it's asked for: None (${last('st0')})`);
check(fetched.slice().sort().join() === 'assets/ui/a.png,assets/ui/b.png,assets/ui/extra.png,rbxassetid://5', `the ImageLabel's, the Sound's and the Decal's under the folder, and the string; not the SurfaceAppearance's (${fetched})`);
check(last('q') === '4 Enum.AssetFetchStatus.Loading', `RequestQueueSize 4; Loading (${last('q')})`);
check(!said('done').length, 'PreloadAsync is still waiting');
await release('assets/ui/b.png', true);
await release('rbxassetid://5', false);
check(!said('done').length && last('failed') === 'rbxassetid://5' && out.some(l => /WARN .*failed to load rbxassetid:\/\/5/.test(l)), `a failed asset: AssetFetchFailed, a warning, and it keeps waiting (${said('failed')})`);
await release('assets/ui/a.png', true);
await release('assets/ui/extra.png', true);
frame(3);
check(last('order') === 'assets/ui/b.png=Success,rbxassetid://5=Failure,assets/ui/a.png=Success,assets/ui/extra.png=Success', `the callback for each as it finished, with its final status (${last('order')})`);
check(last('done') === '0', `then it returns; RequestQueueSize 0 (${last('done')})`);
check(said('chg').join() === 'Loading,Success', `GetAssetFetchStatusChangedSignal: Loading, then Success (${said('chg')})`);

// Loaded already: not fetched again (the callback still runs); the failed one is tried again.
fetched.length = 0;
vm.run('again', `local CP = game:GetService("ContentProvider")
task.spawn(function()
  local got = {}
  CP:PreloadAsync({ "assets/ui/a.png", "rbxassetid://5" }, function(id, st) table.insert(got, id .. "=" .. st.Name) end)
  print("again", table.concat(got, ","), CP:GetAssetFetchStatus("assets/ui/a.png"), CP:GetAssetFetchStatus("rbxassetid://5"))
end)
print("nocb", pcall(function() task.spawn(function() CP:PreloadAsync({ "assets/ui/a.png" }) print("nocbdone") end) end))
print("badcb", pcall(function() CP:PreloadAsync({}, 5) end))`);
frame(2);
check(fetched.join() === 'rbxassetid://5', `a loaded asset isn't fetched again; a failed one is (${fetched})`);
await release('rbxassetid://5', false);
frame(3);
check(last('again') === 'assets/ui/a.png=Success,rbxassetid://5=Failure Enum.AssetFetchStatus.Success Enum.AssetFetchStatus.Failure', `the callback runs for both (${last('again')})`);
check(said('nocbdone').length === 1, 'no callback: fine');
check(/^false.*callbackFunction must be a function/.test(last('badcb') || ''), `a callback that isn't a function is an error (${last('badcb')})`);
check(!errs().length, `no script errors (${errs().join(' | ')})`);
console.log(fails ? `${fails} FAILED` : 'PASS');
process.exit(fails ? 1 : 0);
