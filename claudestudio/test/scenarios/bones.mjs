// Skinned meshes and Bones in the page (runtime/world.js skinBones / updateSkins; assets/models/TestTentacle.glb, a
// column 2 studs wide and 8 tall skinned to "Base" at its foot and "Tip" at its middle):
// - loading it makes the Bones as an import would: Base under the MeshPart at the foot, Tip under Base 4 studs up;
// - Tip.Transform turned 90 degrees about Z swings the upper half over to the -X side (the skinned box reaches 4 studs
//   left of the middle, and no higher than the middle plus the column's half width); back to identity, it stands again;
// - moved while bent, the bent skin goes with the part;
// - an AnimationController's track poses the Bones by name: the column bends while it plays.
export default async function (t) {
  const fail = [];
  const check = (ok, what) => { console.log((ok ? 'ok   ' : 'FAIL ') + what); if (!ok) fail.push(what); };
  const lua = src => t.eval(s => window.studio.vm.run('bones', s), src);
  const out = () => t.logs.filter(l => l.includes('[luau]')).map(l => l.replace(/^\w+ \[luau\] /, ''));
  await t.sim(20);
  await lua(`
    local m = Instance.new("Model") m.Name = "Creature" m.Parent = workspace
    local mp = Instance.new("MeshPart") mp.Name = "Tentacle" mp.Anchored = true mp.MeshId = "assets/models/TestTentacle.glb" mp.CFrame = CFrame.new(7, 6, 8) mp.Parent = m
    local ac = Instance.new("AnimationController") ac.Parent = m Instance.new("Animator").Parent = ac`);
  let bones = null;
  for (let i = 0; i < 200 && !bones; i++) {
    await t.sim(2); await t.page.waitForTimeout(25);
    bones = await t.eval(() => { const mp = window.studio.dm.workspace.children.find(c => c.props.Name === 'Creature')?.children.find(c => c.props.Name === 'Tentacle'); const b = mp && mp.children.find(c => c.ClassName === 'Bone'); return b ? true : null; });
  }
  await lua(`local mp = workspace.Creature.Tentacle
    local base = mp:FindFirstChild("Base") local tip = base and base:FindFirstChild("Tip")
    local function r(v) return string.format("%.2f,%.2f,%.2f", v.X, v.Y, v.Z) end
    print("bones", base and base.ClassName, tip and tip.ClassName, base and r(base.CFrame.Position), tip and r(tip.CFrame.Position), tip and r(tip.WorldPosition), r(mp.Size))`);
  await t.sim(2);
  const line = p => out().filter(l => l.startsWith(p + ' ')).pop() || '';
  check(line('bones') === 'bones Bone Bone 0.00,-4.00,0.00 0.00,4.00,0.00 7.00,6.00,8.00 2.00,8.00,2.00', `the skin's joints become Bones: Base under the MeshPart at its foot, Tip under Base 4 studs up, at the part's middle (${line('bones')})`);
  // The skinned mesh's box in the world (computed with the skeleton applied).
  const box = () => t.eval(() => {
    const s = window.studio, mp = s.dm.workspace.children.find(c => c.props.Name === 'Creature').children.find(c => c.props.Name === 'Tentacle');
    const e = s.world.parts.get(mp), r = e.meshPart.render[0];
    const chain = []; for (let n = r; n; n = n.parent) chain.push(n); // (world matrices as they are now: the steps here don't render)
    for (let i = chain.length - 1; i >= 0; i--) chain[i].computeWorldMatrix(true);
    r.skeleton && r.skeleton.prepare(true);
    r.refreshBoundingInfo({ applySkeleton: true, applyMorph: false });
    const b = r.getBoundingInfo().boundingBox;
    return [b.minimumWorld.x, b.minimumWorld.y, b.maximumWorld.x, b.maximumWorld.y].map(v => +v.toFixed(2));
  });
  const rest = await box();
  check(JSON.stringify(rest) === JSON.stringify([6, 2, 8, 10]), `at rest the column stands: 2 wide, from 2 to 10 (${JSON.stringify(rest)})`);
  await lua(`workspace.Creature.Tentacle.Base.Tip.Transform = CFrame.Angles(0, 0, math.rad(90))`);
  await t.sim(2);
  const bent = await box();
  check(JSON.stringify(bent) === JSON.stringify([3, 2, 8, 7]), `Tip turned 90 degrees about Z: the upper half lies over to -X, reaching 4 studs left of the middle and 1 above it (${JSON.stringify(bent)})`);
  await t.frames(2); await t.golden('bones');
  await lua(`workspace.Creature.Tentacle.CFrame = CFrame.new(9, 6, 8)`);
  await t.sim(2);
  const moved = await box();
  check(JSON.stringify(moved) === JSON.stringify([5, 2, 10, 7]), `moved 2 studs along X while bent, the skin goes with it (${JSON.stringify(moved)})`);
  await lua(`workspace.Creature.Tentacle.CFrame = CFrame.new(7, 6, 8)`);
  await lua(`workspace.Creature.Tentacle.Base.Tip.Transform = CFrame.new()`);
  await t.sim(2);
  const again = await box();
  check(JSON.stringify(again) === JSON.stringify(rest), `Transform back to identity: it stands again (${JSON.stringify(again)})`);
  // An AnimationController's track bends it through the Bones' names.
  await lua(`local ks = Instance.new("KeyframeSequence") ks.Loop = true
    for _, tm in { 0, 1 } do
      local kf = Instance.new("Keyframe") kf.Time = tm kf.Parent = ks
      local root = Instance.new("Pose") root.Name = "Base" root.Weight = 0 root.Parent = kf
      local tip = Instance.new("Pose") tip.Name = "Tip" tip.CFrame = CFrame.Angles(0, 0, math.rad(-90)) tip.Parent = root
    end
    local a = Instance.new("Animation") a.AnimationId = game:GetService("KeyframeSequenceProvider"):RegisterKeyframeSequence(ks)
    workspace.Creature.AnimationController.Animator:LoadAnimation(a):Play(0)`);
  await t.sim(10);
  const played = await box();
  check(JSON.stringify(played) === JSON.stringify([6, 2, 11, 7]), `a track posing "Tip" bends it the other way while it plays (${JSON.stringify(played)})`);
  check(!t.logs.some(l => /\[luau\].*(\berror\b|attempt to)/i.test(l)), 'no script errors');
  if (fail.length) throw new Error(fail.length + ' check(s) failed: ' + fail.join('; '));
}
