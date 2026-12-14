// AvatarRules on the player's own character in play (web/datamodel.js applyAvatarRules, web/play.js's body hooks). Run
// with --body studio: rules apply to R15 characters only, and the default place's is R6.
// - CustomScale to 7 studs: the body is rebuilt taller, its proportions kept (its drawn height measured from the parts);
// - SingleCollider: an invisible CollisionPart welded to the HumanoidRootPart, its top level with the body's top, that
//   follows the character as it walks; with UseCollider the body's parts stop touching;
// - applying nil afterward: the collider gone, the parts' flags back.
export default async function (t) {
  const fail = [];
  const check = (ok, what) => { console.log((ok ? 'ok   ' : 'FAIL ') + what); if (!ok) fail.push(what); };
  const lua = src => t.eval(s => window.studio.vm.run('avatarrules', s), src);
  const out = () => t.logs.filter(l => l.includes('[luau]')).map(l => l.replace(/^\w+ \[luau\] /, ''));
  const line = p => out().filter(l => l.startsWith(p + ' ')).pop() || '';
  const nums = p => line(p).split(' ').slice(1).map(Number);
  await t.sim(30);
  // The body's drawn height: its parts' lowest and highest corners (the HumanoidRootPart aside).
  await lua(`function _G.height(ch)
      local lo, hi = math.huge, -math.huge
      for _, p in ch:GetChildren() do if p:IsA("BasePart") and p.Name ~= "HumanoidRootPart" and p.Name ~= "CollisionPart" then
        local cf, s = p.CFrame, p.Size
        for _, x in { -1, 1 } do for _, y in { -1, 1 } do for _, z in { -1, 1 } do local v = cf * Vector3.new(x * s.X / 2, y * s.Y / 2, z * s.Z / 2) lo = math.min(lo, v.Y) hi = math.max(hi, v.Y) end end end
      end end
      return hi - lo, hi
    end
    local ch = game.Players.LocalPlayer.Character
    print("before", (_G.height(ch)))
    task.spawn(function()
      ch.Humanoid:ApplyAvatarRulesAsync({ AvatarRules = { AvatarBodyRules = { ScaleMode = "CustomScale", CustomWorldHeight = NumberRange.new(7, 7) },
        AvatarCollisionRules = { CollisionMode = "SingleCollider", TouchAndQueryDetectionMode = "UseCollider" } } })
      print("applied")
    end)`);
  for (let i = 0; i < 60 && !line('applied'); i++) await t.sim(5);
  await t.sim(10);
  await lua(`local ch = game.Players.LocalPlayer.Character local h, top = _G.height(ch) local cp = ch:FindFirstChild("CollisionPart")
    print("after", h, cp ~= nil, cp and cp.Transparency, cp and (cp.Position.Y + cp.Size.Y / 2) - top, ch.Head.CanTouch, cp and (cp.Position - ch.HumanoidRootPart.Position).Magnitude)`);
  const before = nums('before')[0], [h, hasCp, tr, topGap, headCollide, off] = line('after').split(' ').slice(1);
  check(Math.abs(+h - 7) < 0.15 && before > 0 && Math.abs(before - 7) > 0.5, `CustomScale: the body rebuilt 7 studs tall (from ${before && before.toFixed(2)}; now ${(+h).toFixed(2)})`);
  check(hasCp === 'true' && tr === '1' && Math.abs(+topGap) < 0.15 && headCollide === 'false', `SingleCollider (UseCollider): an invisible CollisionPart, its top level with the body's; the head no longer touches (${line('after')})`);
  // Walk forward a second: the collider keeps its place on the root.
  await t.sim(60, { move: [0, 1] });
  await lua(`local ch = game.Players.LocalPlayer.Character local cp = ch:FindFirstChild("CollisionPart") print("walked", (cp.Position - ch.HumanoidRootPart.Position).Magnitude, ch.HumanoidRootPart.Position.Z)`);
  const [off2] = nums('walked');
  check(Math.abs(off2 - +off) < 0.05, `walking, the CollisionPart stays welded where it was on the root (${(+off).toFixed(3)} then ${off2.toFixed(3)} from it)`);
  await lua(`task.spawn(function() local ch = game.Players.LocalPlayer.Character ch.Humanoid:ApplyAvatarRulesAsync() print("undone", ch:FindFirstChild("CollisionPart") ~= nil, ch.Head.CanTouch) end)`);
  for (let i = 0; i < 40 && !line('undone'); i++) await t.sim(5);
  check(line('undone') === 'undone false true', `applying nil: the collider gone, the parts' flags back (${line('undone')})`);
  check(!t.logs.some(l => /\[luau\].*(\berror\b|attempt to)/i.test(l)), 'no script errors');
  if (fail.length) throw new Error(fail.length + ' check(s) failed: ' + fail.join('; '));
}
