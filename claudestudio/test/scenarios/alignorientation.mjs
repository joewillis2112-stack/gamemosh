// AlignOrientation's AlignType (runtime/constraints.js; classes/AlignOrientation.yaml, enums/AlignType.yaml), with no
// gravity so the blocks turn in place, measured from the parts after 2 s:
// - PrimaryAxisLookAt (one attachment): the block's X axis points at LookAtPosition;
// - PrimaryAxisPerpendicular: let go 30 degrees off the goal's X axis, its X ends square to it;
// - AllAxes from PrimaryAxis and SecondaryAxis: its X and Y end on them;
// - PrimaryAxisParallel: its X on the goal's, turned about it as it was (no torque about the axis);
// - AlignPosition's per-axis force limits along the world's axes or Attachment0's (ForceRelativeTo).
export default async function (t) {
  const fail = [];
  const check = (ok, what) => { console.log((ok ? 'ok   ' : 'FAIL ') + what); if (!ok) fail.push(what); };
  const run = async (src, n = 1) => { await t.eval(s => window.studio.vm.run('ao', s), src); await t.sim(n); };
  await t.sim(30);
  await run(`workspace.Gravity = 0
    local function block(name, cf, type, set)
      local p = Instance.new("Part") p.Name = name p.Size = Vector3.new(4, 1, 2) p.CFrame = cf p.Parent = workspace
      local a = Instance.new("Attachment") a.Parent = p
      local ao = Instance.new("AlignOrientation") ao.Mode = Enum.OrientationAlignmentMode.OneAttachment ao.Attachment0 = a
      ao.AlignType = type ao.Responsiveness = 40 ao.MaxTorque = math.huge set(ao) ao.Parent = p
    end
    block("Looker", CFrame.new(0, 80, 0), Enum.AlignType.PrimaryAxisLookAt, function(ao) ao.LookAtPosition = Vector3.new(10, 90, -10) end)
    block("Square", CFrame.new(20, 80, 0) * CFrame.Angles(0, 0, math.rad(30)), Enum.AlignType.PrimaryAxisPerpendicular, function(ao) ao.PrimaryAxis = Vector3.xAxis end)
    block("Axes", CFrame.new(40, 80, 0), Enum.AlignType.AllAxes, function(ao) ao.PrimaryAxis = Vector3.new(0, 0, -1) ao.SecondaryAxis = Vector3.new(1, 1, 0) end)
    block("Parallel", CFrame.new(60, 80, 0) * CFrame.Angles(math.rad(50), 0, 0) * CFrame.Angles(0, 0, math.rad(40)), Enum.AlignType.PrimaryAxisParallel, function(ao) ao.PrimaryAxis = Vector3.xAxis end)`, 120);
  const r = await t.eval(() => { const ws = window.studio.dm.workspace, o = {}; for (const n of ['Looker', 'Square', 'Axes', 'Parallel']) { const p = ws.children.find(c => c.props.Name === n), m = p.props.CFrame.m; o[n] = { x: [m[3], m[6], m[9]], y: [m[4], m[7], m[10]], p: [m[0], m[1], m[2]] }; } return o; });
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], f = v => v.map(c => c.toFixed(3)).join(',');
  const want = [10, 10, -10].map(c => c / Math.sqrt(300));
  check(dot(r.Looker.x, want) > 0.9995, `PrimaryAxisLookAt: X points at LookAtPosition (${f(r.Looker.x)} vs ${f(want)})`);
  check(Math.abs(dot(r.Square.x, [1, 0, 0])) < 0.01, `PrimaryAxisPerpendicular: X square to the goal's X (${f(r.Square.x)})`);
  const y = [Math.SQRT1_2, Math.SQRT1_2, 0];
  check(dot(r.Axes.x, [0, 0, -1]) > 0.9995 && dot(r.Axes.y, y) > 0.9995, `AllAxes: X on PrimaryAxis (0, 0, -1), Y on SecondaryAxis squared (${f(r.Axes.x)}; ${f(r.Axes.y)})`);
  // Parallel: X on (1, 0, 0); about it, the block's Y where the turn that brought X there left it (not snapped to world Y).
  check(dot(r.Parallel.x, [1, 0, 0]) > 0.9995 && Math.abs(r.Parallel.y[1]) < 0.95, `PrimaryAxisParallel: X on the goal's; free about it (${f(r.Parallel.x)}; Y ${f(r.Parallel.y)})`);
  check([r.Looker, r.Square, r.Axes, r.Parallel].every((b, i) => Math.hypot(b.p[0] - 20 * i, b.p[1] - 80, b.p[2]) < 0.05), `the blocks turned in place (${[r.Looker, r.Square, r.Axes, r.Parallel].map(b => f(b.p)).join(' ')})`);
  // AlignPosition's per-axis limits (ForceLimitMode PerAxis, MaxAxesForce 0 along X): along the world's X, the block
  // only moves in Y; along an attachment turned 90 degrees about Z (its X is the world's Y), only in X.
  await run(`local function seeker(name, x, rel)
      local p = Instance.new("Part") p.Name = name p.Size = Vector3.new(2, 2, 2) p.CFrame = CFrame.new(x, 120, 0) p.Parent = workspace
      local a = Instance.new("Attachment") a.CFrame = CFrame.Angles(0, 0, math.rad(90)) a.Parent = p
      local ap = Instance.new("AlignPosition") ap.Mode = Enum.PositionAlignmentMode.OneAttachment ap.Attachment0 = a ap.Position = Vector3.new(x + 6, 126, 0)
      ap.ForceLimitMode = Enum.ForceLimitMode.PerAxis ap.MaxAxesForce = Vector3.new(0, 1e6, 1e6) ap.ForceRelativeTo = rel ap.Responsiveness = 40 ap.Parent = p
      local ao = Instance.new("AlignOrientation") ao.Mode = Enum.OrientationAlignmentMode.OneAttachment ao.Attachment0 = a ao.CFrame = a.WorldCFrame ao.RigidityEnabled = true ao.Parent = p
    end
    seeker("WorldAxes", 0, Enum.ActuatorRelativeTo.World) seeker("AttAxes", 20, Enum.ActuatorRelativeTo.Attachment0)`, 120);
  const sk = await t.eval(() => Object.fromEntries(['WorldAxes', 'AttAxes'].map(n => { const cf = window.studio.dm.workspace.children.find(c => c.props.Name === n).props.CFrame; return [n, [cf.x, cf.y, cf.z]]; })));
  const mv = (n, x0) => [sk[n][0] - x0, sk[n][1] - 120];
  const [wx, wy] = mv('WorldAxes', 0), [ax, ay] = mv('AttAxes', 20);
  check(Math.abs(wx) < 0.05 && Math.abs(wy - 6) < 0.1 && Math.abs(ax - 6) < 0.1 && Math.abs(ay) < 0.05, `AlignPosition ForceRelativeTo: no force along the world's X moves it only in Y (${wx.toFixed(3)}, ${wy.toFixed(3)}); along a turned attachment's X, only in X (${ax.toFixed(3)}, ${ay.toFixed(3)})`);
  if (fail.length) throw new Error(fail.length + ' failed');
}
