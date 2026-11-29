// BasePart:ApplyImpulse / ApplyAngularImpulse / ApplyImpulseAtPosition through the physics (runtime/world.js impulse):
// a loose 2-stud cube of mass m given (10 m, 0, 0) moves at 10 studs/s along X the next frame; an angular impulse
// spins it; one at a point off its centre both moves and spins it; an anchored part doesn't move; a welded assembly
// takes the impulse as a whole (its root's velocity).
export default async function (t) {
  const fail = [];
  const check = (ok, what) => { console.log((ok ? 'ok   ' : 'FAIL ') + what); if (!ok) fail.push(what); };
  const run = src => t.eval(s => window.studio.vm.run('imp', s), src);
  const logs = tag => (t.logs.filter(l => l.includes(`[luau] ${tag} `)).pop() || '').replace(new RegExp(`^.*\\[luau\\] ${tag} ?`), '');
  await t.sim(10);
  await run(`local function cube(name, pos, anchored) local p = Instance.new("Part"); p.Name = name; p.Size = Vector3.new(2, 2, 2); p.Anchored = anchored == true; p.CFrame = CFrame.new(pos); p.Parent = workspace; return p end
    local a = cube("Push", Vector3.new(0, 200, 300)); local b = cube("Spin", Vector3.new(20, 200, 300)); local c = cube("Off", Vector3.new(40, 200, 300)); local d = cube("Fixed", Vector3.new(60, 200, 300), true)
    local e = cube("Root", Vector3.new(80, 200, 300)); local f = cube("Leaf", Vector3.new(82, 200, 300)); local w = Instance.new("WeldConstraint"); w.Part0 = e; w.Part1 = f; w.Parent = e`);
  await t.sim(2);
  await run(`local m = workspace.Push:GetMass()
    workspace.Push:ApplyImpulse(Vector3.new(10 * m, 0, 0))
    workspace.Spin:ApplyAngularImpulse(Vector3.new(0, 50, 0))
    workspace.Off:ApplyImpulseAtPosition(Vector3.new(0, 0, 30), workspace.Off.Position + Vector3.new(1, 0, 0))
    workspace.Fixed:ApplyImpulse(Vector3.new(1000, 0, 0))
    workspace.Leaf:ApplyImpulse(Vector3.new(10 * (workspace.Root.AssemblyMass), 0, 0))`);
  await t.sim(2);
  await run(`local function v(p) local x = p.AssemblyLinearVelocity return string.format("%.2f,%.2f", x.X, x.Z) end
    local function w(p) local x = p.AssemblyAngularVelocity return string.format("%.2f", x.Magnitude) end
    print("imp", v(workspace.Push), w(workspace.Spin), v(workspace.Off), w(workspace.Off), workspace.Fixed.Position.X, v(workspace.Root))`);
  await t.sim(1);
  const [push, spin, offV, offW, fixed, root] = logs('imp').split(' ');
  check(Math.abs(+push.split(',')[0] - 10) < 0.3, `ApplyImpulse(10 m along X): 10 studs/s (${push})`);
  check(+spin > 0.5, `ApplyAngularImpulse spins it (${spin} rad/s)`);
  check(+offV.split(',')[1] > 0.5 && +offW > 0.5, `ApplyImpulseAtPosition off the centre: it moves and spins (${offV}, ${offW} rad/s)`);
  check(+fixed === 60, `an anchored part doesn't move (${fixed})`);
  check(Math.abs(+root.split(',')[0] - 10) < 0.3, `an impulse on a welded leaf moves the whole assembly (${root})`);
  if (fail.length) throw new Error(fail.length + ' failed');
}
