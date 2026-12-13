// Axes and Faces crossing to the engine (luau/binding.cpp T_AXES / T_FACES, web/datamodel.js AxesV / FacesV), and the
// classes that hold them, from Luau:
// - Handles.Faces and ArcHandles.Axes: defaults (all), set and read back, a wrong type an error; Changed fires;
// - BasePart.ResizeableFaces: every face for a Part, the long axis's two for a TrussPart; read-only;
// - the place file keeps Faces and Axes.
import createLuau from '../web/luau.mjs';
import { DataModel } from '../web/datamodel.js';
import { startLuau } from '../web/luau.js';
import { savePlace, loadPlace } from '../web/placefile.js';

const out = [];
const dm = new DataModel();
const vm = await startLuau(createLuau, dm, (s, lvl) => out.push((lvl === 2 ? 'ERR ' : lvl === 1 ? 'WARN ' : '') + s));
let t = 0, fails = 0;
const frame = (n = 1) => { for (let i = 0; i < n; i++) { t += 1 / 60; dm.stepClock(1 / 60); dm.flushDeferred(); vm.step(t); vm.flush(); } };
const check = (ok, what) => { console.log((ok ? 'ok   ' : 'FAIL ') + what); if (!ok) fails++; };
const said = tag => out.filter(l => l === tag || l.startsWith(tag + ' ')).map(l => l.slice(tag.length + 1));
const last = tag => said(tag).pop();
const errs = () => out.filter(l => l.startsWith('ERR '));
vm.run('a', `local h = Instance.new("Handles") h.Name = "H" h.Parent = workspace
local a = Instance.new("ArcHandles") a.Name = "A" a.Parent = workspace
print("def", h.Faces.Top, h.Faces.Front, a.Axes.X, a.Axes.Z, typeof(h.Faces), typeof(a.Axes), h.Style)
h.Changed:Connect(function(p) if p == "Faces" then print("changed", p) end end)
h.Faces = Faces.new(Enum.NormalId.Top, Enum.NormalId.Right)
print("set", h.Faces.Top, h.Faces.Right, h.Faces.Left, h.Faces == Faces.new(Enum.NormalId.Right, Enum.NormalId.Top))
a.Axes = Axes.new(Enum.Axis.Y)
print("axes", a.Axes.X, a.Axes.Y, a.Axes.Z)
print("bad", pcall(function() h.Faces = Axes.new(Enum.Axis.X) end))
local p = Instance.new("Part") p.Parent = workspace
local tr = Instance.new("TrussPart") tr.Size = Vector3.new(2, 10, 2) tr.Parent = workspace
local tr2 = Instance.new("TrussPart") tr2.Size = Vector3.new(12, 2, 2) tr2.Parent = workspace
local function names(f) local n = {} for _, k in { "Right", "Top", "Back", "Left", "Bottom", "Front" } do if f[k] then table.insert(n, k) end end return table.concat(n, ",") end
print("rf", names(p.ResizeableFaces), names(tr.ResizeableFaces), names(tr2.ResizeableFaces))
print("ro", pcall(function() p.ResizeableFaces = Faces.new() end))`);
frame(2);
check(last('def') === 'true true true true Faces Axes Enum.HandlesStyle.Resize', `defaults: every face and axis; Style Resize (${last('def')})`);
check(last('set') === 'true true false true' && said('changed').length === 1, `Faces set and read back, equal to the same set; Changed fired (${last('set')})`);
check(last('axes') === 'false true false', `Axes set and read back (${last('axes')})`);
check(/^false.*Faces expected/.test(last('bad') || ''), `an Axes where Faces go is an error (${last('bad')})`);
check(last('rf') === 'Right,Top,Back,Left,Bottom,Front Top,Bottom Right,Left', `ResizeableFaces: all for a Part; the long axis's for a TrussPart (${last('rf')})`);
check(/^false.*read only/i.test(last('ro') || ''), 'ResizeableFaces is read-only');
const file = savePlace(dm), back = new DataModel(); loadPlace(back, JSON.parse(JSON.stringify(file)));
const hb = back.workspace.children.find(c => c.props.Name === 'H'), ab = back.workspace.children.find(c => c.props.Name === 'A');
check(hb && hb.props.Faces.mask === 3 && ab && ab.props.Axes.mask === 2, `the place file keeps Faces and Axes (${hb && hb.props.Faces.mask}, ${ab && ab.props.Axes.mask})`);
check(!errs().length, `no script errors (${errs().join(' | ')})`);
console.log(fails ? `${fails} FAILED` : 'PASS');
process.exit(fails ? 1 : 0);
