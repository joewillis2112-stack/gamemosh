// BasePart:BindToCollisionSummaries (runtime/collisionsummaries.js, luau/lib_callbacks.h; classes/BasePart.yaml), on
// places/npc-lab.luau:
// - a block dropped on an anchored pad: its callback gets summaries (Part0 the block, Part1 the pad, the point on the
//   pad's top, Normal out of the block toward the pad, the pad approaching it at the impact, Area 0, Time);
// - the pad subscribed too gets its own, Part0 the pad and the normal flipped;
// - a CanCollide-false ball falls through another pad: no summaries;
// - Disconnect ends them; a nil callback and a part outside the Workspace are errors.
export default async function (t) {
  const fail = [];
  const check = (ok, what) => { console.log((ok ? 'ok   ' : 'FAIL ') + what); if (!ok) fail.push(what); };
  const run = async (src, n = 1) => { await t.eval(s => window.studio.vm.run('cs', s), src); if (n) await t.sim(n); };
  const ask = async src => { const before = t.logs.length; await run(`print("@ask", ${src})`, 0); await t.sim(1); const l = t.logs.slice(before).find(x => x.includes('[luau] @ask')); return l ? l.replace(/^.*\[luau\] @ask ?/, '') : null; };
  await t.sim(30);
  await run(`local function part(name, pos, size, anchored) local p = Instance.new("Part") p.Name = name p.Size = size p.CFrame = CFrame.new(pos) p.Anchored = anchored p.Parent = workspace return p end
    _G.pad = part("SumPad", Vector3.new(80, 0.5, 120), Vector3.new(8, 1, 8), true)
    _G.block = part("SumBlock", Vector3.new(80, 10, 120), Vector3.new(2, 2, 2), false)
    _G.got, _G.padGot = {}, {}
    _G.conn = _G.block:BindToCollisionSummaries(function(list) for _, s in list do table.insert(_G.got, s) end end)
    _G.padConn = _G.pad:BindToCollisionSummaries(function(list) for _, s in list do table.insert(_G.padGot, s) end end)
    local pad2 = part("SumPad2", Vector3.new(100, 0.5, 120), Vector3.new(8, 1, 8), true)
    _G.ghost = part("SumGhost", Vector3.new(100, 8, 120), Vector3.new(2, 2, 2), false) _G.ghost.CanCollide = false
    _G.ghostGot = 0 _G.ghost:BindToCollisionSummaries(function(list) _G.ghostGot += #list end)
    _G.first = nil
    _G.block.Touched:Connect(function() end)`, 1);
  // Until it lands.
  for (let i = 0; i < 30 && (await ask('#_G.got')) === '0'; i++) await t.sim(5);
  const s = await ask(`(function() local s = _G.got[1] if not s then return "none" end
    return string.format("%s %s %.2f %.1f,%.1f,%.1f %.1f %s %s", s.Part0.Name, s.Part1.Name, s.Point.Y, s.Normal.X, s.Normal.Y, s.Normal.Z, s.RelativeVelocity.Y, tostring(s.Area), typeof(s.Time)) end)()`);
  const f = (s || '').split(' ');
  check(f[0] === 'SumBlock' && f[1] === 'SumPad', `the block's summaries: Part0 the block, Part1 the pad (${s})`);
  check(Math.abs(+f[2] - 1) < 0.2, `the point on the pad's top (y ${f[2]})`);
  check(f[3] === '0.0,-1.0,0.0' || f[3] === '-0.0,-1.0,-0.0' || f[3] === '0.0,-1.0,-0.0' || f[3] === '-0.0,-1.0,0.0', `Normal out of the block toward the pad (${f[3]})`);
  check(+f[4] > 1, `RelativeVelocity: the pad approaching the falling block (y ${f[4]})`);
  check(f[5] === '0' && f[6] === 'number', `Area 0 (one point), Time a number (${f[5]} ${f[6]})`);
  const p = await ask(`(function() local s = _G.padGot[1] if not s then return "none" end return string.format("%s %s %.1f %.1f", s.Part0.Name, s.Part1.Name, s.Normal.Y, s.RelativeVelocity.Y) end)()`);
  const g = (p || '').split(' ');
  check(g[0] === 'SumPad' && g[1] === 'SumBlock' && +g[2] === 1 && +g[3] < -1, `the pad subscribed too: its own, Part0 the pad, the normal flipped, the block approaching it (${p})`);
  await t.sim(60);
  check((await ask('_G.ghostGot')) === '0', 'a CanCollide-false part makes no summaries');
  await run('_G.conn:Disconnect(); _G.after = #_G.got; _G.block.AssemblyLinearVelocity = Vector3.new(0, 30, 0)', 60);
  check((await ask('#_G.got - _G.after')) === '0', 'Disconnect ends them');
  check(/callback/.test(await ask('select(2, pcall(function() _G.block:BindToCollisionSummaries(nil) end))')), 'a nil callback is an error');
  check(/Workspace/.test(await ask('select(2, pcall(function() Instance.new("Part"):BindToCollisionSummaries(function() end) end))')), 'a part outside the Workspace is an error');
  if (fail.length) throw new Error(fail.length + ' check(s) failed');
}
