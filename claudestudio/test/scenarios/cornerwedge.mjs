// CornerWedgePart and Part.Shape CornerWedge in play (runtime/world.js wedgeMesh, its hull collider): a pyramid on the
// part's bottom face, its apex over the front-right corner, CFrame * (X/2, Y/2, -Z/2):
// - drawn so (the golden, from the front right: the apex the nearest top corner), and collided so: a ball dropped on
//   its left slope rolls off to its left (-X), one on its back slope off to its back (+Z), one over its apex corner's
//   upright faces lands on top of it, not beside it;
// - a loose one dropped flat settles on its base, upright, its base on the floor;
// - its physics mass is its Mass (a third of its box's).
export default async function (t) {
  const fail = [];
  const check = (ok, what) => { console.log((ok ? 'ok   ' : 'FAIL ') + what); if (!ok) fail.push(what); };
  const lua = src => t.eval(s => window.studio.vm.run('cwedge', s), src);
  const out = () => t.logs.filter(l => l.includes('[luau]')).map(l => l.replace(/^\w+ \[luau\] /, ''));
  const line = p => out().filter(l => l.startsWith(p + ' ')).pop() || '';
  const nums = p => line(p).split(' ').slice(1).map(Number);
  await t.sim(5);
  await lua(`
    local cw = Instance.new("CornerWedgePart") cw.Name = "CW" cw.Anchored = true cw.Size = Vector3.new(8, 6, 8) cw.CFrame = CFrame.new(0, 3, -20)
    cw.Color = Color3.fromRGB(235, 120, 60) cw.Parent = workspace
    local p = Instance.new("Part") p.Name = "PCW" p.Shape = Enum.PartType.CornerWedge p.Anchored = true p.Size = Vector3.new(4, 4, 6)
    p.CFrame = CFrame.new(-10, 2, -20) * CFrame.Angles(0, math.rad(90), 0) p.Color = Color3.fromRGB(70, 150, 220) p.Parent = workspace
    local function ball(name, pos) local b = Instance.new("Part") b.Name = name b.Shape = Enum.PartType.Ball b.Size = Vector3.new(1, 1, 1) b.Position = pos b.Parent = workspace return b end
    -- Over the left slope (local -3, z 1): its height there -2.25; over the back slope (local 2, z 3): -2.25; near the apex (3.4, -3.4).
    _G.bl, _G.bb, _G.ba = ball("OnLeft", Vector3.new(-3, 9, -19)), ball("OnBack", Vector3.new(2, 9, -17)), ball("OnTop", Vector3.new(3.4, 9, -23.4))
    _G.loose = Instance.new("CornerWedgePart") _G.loose.Name = "Loose" _G.loose.Size = Vector3.new(4, 4, 4) _G.loose.CFrame = CFrame.new(16, 8, -20) _G.loose.Parent = workspace
    print("made", math.round(_G.loose.Mass * 1000) / 1000)
  `);
  await t.sim(15);
  await lua(`print("early", _G.ba.Position.Y)`);
  await t.sim(165);
  await lua(`
    local l = _G.loose
    print("loose", l.Position.Y, l.CFrame.UpVector.Y, l.AssemblyLinearVelocity.Magnitude)
    print("balls", _G.bl.Position.X, _G.bb.Position.Z, _G.ba.Position.Y)
    print("mass", math.round(l.AssemblyMass * 1000) / 1000)
  `);
  const [ly, lup, lv] = nums('loose');
  check(Math.abs(ly - 2) < 0.1 && lup > 0.99 && lv < 0.2, `a loose corner wedge dropped flat settles upright on its base (${line('loose')})`);
  const [bx, bz] = nums('balls');
  check(bx < -4.4, `a ball on its left slope rolls off to its left (-X): x ${bx.toFixed(2)}`);
  check(bz > -15.6, `one on its back slope rolls off to its back (+Z): z ${bz.toFixed(2)}`);
  const top = nums('early')[0];
  check(top > 5, `one dropped near the apex lands on it, high, not beside it (y ${top && top.toFixed(2)} after a quarter second)`);
  check(Math.abs(nums('mass')[0] - nums('made')[0]) < 1e-3 && Math.abs(nums('made')[0] - 0.7 * 64 / 3) < 0.01, `its physics mass is its Mass, a third of its box's (${line('made')}, ${line('mass')})`);
  await lua(`local c = workspace.CurrentCamera c.CameraType = Enum.CameraType.Scriptable c.CFrame = CFrame.lookAt(Vector3.new(12, 13, -36), Vector3.new(-3, 2, -20))`);
  if (t.shot) { await t.frames(3); await t.golden('cornerwedge'); }
  check(!t.logs.some(l => /\[luau\].*(\berror\b|attempt to)/i.test(l)), 'no script errors');
  if (fail.length) throw new Error(fail.length + ' check(s) failed: ' + fail.join('; '));
}
