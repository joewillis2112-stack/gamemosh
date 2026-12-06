// LineForce and TorsionSpringConstraint (runtime/constraints.js; classes/LineForce.yaml, TorsionSpringConstraint.yaml),
// measured from the parts:
// - a LineForce of 2 m g toward a target overhead lifts its part at g (net), half g t² in t;
// - with InverseSquareLaw (Magnitude / d², held to MaxForce) the pull grows as it closes in;
// - ReactionForceEnabled: two equal parts in the air pulled together equally;
// - a door on a hinge, let go 60° open, its TorsionSpringConstraint (critically damped) brings it back near shut,
//   CurrentAngle its secondary axes' angle.
export default async function (t) {
  const fail = [];
  const check = (ok, what) => { console.log((ok ? 'ok   ' : 'FAIL ') + what); if (!ok) fail.push(what); };
  const run = async (src, n = 1) => { await t.eval(s => window.studio.vm.run('lf', s), src); await t.sim(n); };
  const pos = names => t.eval(ns => { const ws = window.studio.dm.workspace; return ns.map(n => { const cf = ws.children.find(c => c.props.Name === n).props.CFrame; return [cf.x, cf.y, cf.z]; }); }, names);
  await t.sim(30);
  await run(`local g = workspace.Gravity
    local function part(name, cf, size, anchored) local p = Instance.new("Part") p.Name = name p.Size = size p.CFrame = cf p.Anchored = anchored p.Parent = workspace return p end
    local function att(p, cf) local a = Instance.new("Attachment") a.CFrame = cf or CFrame.new() a.Parent = p return a end
    -- Lifted at g: 2 m g toward a target 40 studs up.
    local puller, top = part("Puller", CFrame.new(40, 20, 0), Vector3.new(2, 2, 2), false), part("Top", CFrame.new(40, 60, 0), Vector3.new(2, 2, 2), true)
    local lf = Instance.new("LineForce") lf.Attachment0 = att(puller) lf.Attachment1 = att(top) lf.Magnitude = 2 * puller:GetMass() * g lf.Parent = puller
    -- Inverse square: 2 m g at 20 studs, at most 3 m g.
    local magnet, top2 = part("Magnet", CFrame.new(60, 20, 0), Vector3.new(2, 2, 2), false), part("Top2", CFrame.new(60, 40, 0), Vector3.new(2, 2, 2), true)
    local lf2 = Instance.new("LineForce") lf2.Attachment0 = att(magnet) lf2.Attachment1 = att(top2) lf2.InverseSquareLaw = true lf2.Magnitude = 2 * magnet:GetMass() * g * 400 lf2.MaxForce = 3 * magnet:GetMass() * g lf2.Parent = magnet
    -- Reaction: two parts 20 studs apart in the air.
    local a, b = part("Left", CFrame.new(-50, 80, 0), Vector3.new(2, 2, 2), false), part("Right", CFrame.new(-30, 80, 0), Vector3.new(2, 2, 2), false)
    local lf3 = Instance.new("LineForce") lf3.Attachment0 = att(a) lf3.Attachment1 = att(b) lf3.Magnitude = 3000 lf3.ReactionForceEnabled = true lf3.Parent = a
    -- The door: a frame post, a 6 x 8 panel hinged at its left edge about the world's up, let go 60 degrees open.
    local post = part("Post", CFrame.new(80, 10, 0), Vector3.new(1, 10, 1), true)
    local hingeAt = CFrame.new(80.5, 10, 0)
    local panel = part("Panel", hingeAt * CFrame.Angles(0, math.rad(60), 0) * CFrame.new(3, 0, 0), Vector3.new(6, 8, 0.5), false)
    local axes = CFrame.fromMatrix(Vector3.zero, Vector3.new(0, 1, 0), Vector3.new(1, 0, 0))
    local a0 = att(post, CFrame.new(0.5, 0, 0) * axes) local a1 = att(panel, CFrame.new(-3, 0, 0) * axes)
    local h = Instance.new("HingeConstraint") h.Attachment0 = a0 h.Attachment1 = a1 h.Parent = post
    local ts = Instance.new("TorsionSpringConstraint") ts.Name = "Spring" ts.Attachment0 = a0 ts.Attachment1 = a1 ts.Stiffness = 2000
    local I = panel:GetMass() * 36 / 3 ts.Damping = 2 * math.sqrt(2000 * I) ts.Parent = post
    print("lfmass", puller:GetMass(), g)`, 1);
  const [y0a, y0m, l0, r0] = (await pos(['Puller', 'Magnet', 'Left', 'Right'])).map((p, i) => i < 2 ? p[1] : p[0]);
  const angle = () => t.eval(() => window.studio.dm.workspace.children.find(c => c.props.Name === 'Post').children.find(c => c.props.Name === 'Spring').props.CurrentAngle);
  const a0 = await angle();
  await t.sim(15); // 0.25 s
  const [pu, mg, lt, rt] = await pos(['Puller', 'Magnet', 'Left', 'Right']);
  const T = 15 / 60, want = 0.5 * 196.2 * T * T;
  check(Math.abs((pu[1] - y0a) - want) < want * 0.15, `LineForce 2 m g: up at g, ${want.toFixed(2)} studs in 0.25 s (${(pu[1] - y0a).toFixed(2)})`);
  check(mg[1] - y0m > want * 1.02 && mg[1] - y0m < 2 * want * 1.05, `InverseSquareLaw: more than g as it closes in, no more than MaxForce allows (${(mg[1] - y0m).toFixed(2)}; g: ${want.toFixed(2)}, cap: ${(2 * want).toFixed(2)})`);
  check(lt[0] - l0 > 0.5 && Math.abs((lt[0] - l0) + (rt[0] - r0)) < 0.05 * (lt[0] - l0), `ReactionForceEnabled: both pulled together, equally (${(lt[0] - l0).toFixed(3)}, ${(rt[0] - r0).toFixed(3)})`);
  const a1 = await angle();
  check(Math.abs(a0 - 60) < 1 && a1 < a0 - 1, `TorsionSpringConstraint: CurrentAngle 60 when let go, then closing (${a0.toFixed(2)} -> ${a1.toFixed(2)})`);
  await t.sim(180);
  const a2 = await angle();
  check(a2 < 5, `critically damped: near shut after 3 s (${a2.toFixed(2)} degrees)`);
  if (fail.length) throw new Error(fail.length + ' failed');
}
