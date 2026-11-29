// RunService:BindToRenderStep in the play loop (luau/lib_callbacks.h; web/play.js fires __RenderStep during PreRender):
// a bound function runs once a frame, with the frame's dt, before RenderStepped's handlers; unbound, it stops.
export default async function (t) {
  const fail = [];
  const check = (ok, what) => { console.log((ok ? 'ok   ' : 'FAIL ') + what); if (!ok) fail.push(what); };
  const run = src => t.eval(s => window.studio.vm.run('rs', s), src);
  const logs = tag => (t.logs.filter(l => l.includes(`[luau] ${tag} `)).pop() || '').replace(new RegExp(`^.*\\[luau\\] ${tag} ?`), '');
  await t.sim(10);
  await run(`local R = game:GetService("RunService")
    _G.seq = {} _G.n = 0 _G.dt = 0
    R.RenderStepped:Connect(function() table.insert(_G.seq, "RS") end)
    R:BindToRenderStep("probe", Enum.RenderPriority.Camera.Value - 1, function(dt) _G.n += 1 _G.dt = dt table.insert(_G.seq, "B") end)`);
  await t.sim(30);
  await run(`print("rs", _G.n, string.format("%.4f", _G.dt), table.concat(_G.seq, "", #_G.seq - 5, #_G.seq)) game:GetService("RunService"):UnbindFromRenderStep("probe") _G.n = 0`);
  await t.sim(10);
  await run(`print("rs2", _G.n)`);
  await t.sim(1);
  const [n, dt, seq] = logs('rs').split(' ');
  check(+n >= 29 && +n <= 31 && Math.abs(+dt - 1 / 60) < 1e-3, `bound at Camera - 1: once a frame (${n} in 30), dt the frame's (${dt})`);
  check(/^(BRS){3}$/.test(seq), `before RenderStepped each frame (${seq})`);
  check(logs('rs2') === '0', 'unbound: no more calls');
  if (fail.length) throw new Error(fail.length + ' failed');
}
