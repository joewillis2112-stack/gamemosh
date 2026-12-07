// Workspace.Gravity (classes/Workspace.yaml; web/play.js syncGravity), measured from the parts and the character:
// - at Gravity 50 a part let go falls g t² / 2 in a second (25 studs, not 98 at the default 196.2);
// - at Gravity 0 a part stays where it is let go;
// - the character's jump with UseJumpPower (JumpPower 50) rises JumpPower² / 2g: twice as high at half the gravity;
//   with JumpHeight it rises JumpHeight whatever the gravity.
export default async function (t) {
  const fail = [];
  const check = (ok, what) => { console.log((ok ? 'ok   ' : 'FAIL ') + what); if (!ok) fail.push(what); };
  const run = async (src, n = 1) => { await t.eval(s => window.studio.vm.run('grav', s), src); await t.sim(n); };
  const y = name => t.eval(n => window.studio.dm.workspace.children.find(c => c.props.Name === n).props.CFrame.y, name);
  await t.sim(60);
  await run(`workspace.Gravity = 50 local p = Instance.new("Part") p.Name = "Drop" p.Size = Vector3.new(2, 2, 2) p.CFrame = CFrame.new(30, 100, 30) p.Parent = workspace`, 1);
  const y0 = await y('Drop'); await t.sim(60); const y1 = await y('Drop');
  check(Math.abs((y0 - y1) - 25) < 1, `Gravity 50: a part falls 25 studs in a second (${(y0 - y1).toFixed(2)})`);
  await run(`workspace.Gravity = 0 local p = Instance.new("Part") p.Name = "Float" p.Size = Vector3.new(2, 2, 2) p.CFrame = CFrame.new(40, 100, 30) p.Parent = workspace`, 60);
  check(Math.abs((await y('Float')) - 100) < 0.01, `Gravity 0: a part stays where it was let go (y ${(await y('Float')).toFixed(3)})`);
  // The character's jump apex above where it stood, at a gravity and a jump setting.
  const jump = async (g, usePower) => {
    await run(`workspace.Gravity = ${g} local h = game.Players.LocalPlayer.Character.Humanoid h.UseJumpPower = ${usePower} h.JumpPower = 50 h.JumpHeight = 7.2`, 90);
    const base = await t.eval(() => window.studio.dm.workspace.children.find(c => c.props.Name === window.studio.dm.service('Players').props.LocalPlayer.props.Name).children.find(c => c.props.Name === 'HumanoidRootPart').props.CFrame.y);
    await run(`game.Players.LocalPlayer.Character.Humanoid.Jump = true`, 1);
    let top = base;
    for (let i = 0; i < 150; i++) { await t.sim(1); top = Math.max(top, await t.eval(() => window.studio.dm.workspace.children.find(c => c.props.Name === window.studio.dm.service('Players').props.LocalPlayer.props.Name).children.find(c => c.props.Name === 'HumanoidRootPart').props.CFrame.y)); }
    return top - base;
  };
  const full = await jump(196.2, true), half = await jump(98.1, true), heightHalf = await jump(98.1, false);
  check(Math.abs(full - 2500 / 392.4) < 0.4 && Math.abs(half - 2500 / 196.2) < 0.6, `UseJumpPower 50: ${(2500 / 392.4).toFixed(2)} studs at 196.2, ${(2500 / 196.2).toFixed(2)} at 98.1 (${full.toFixed(2)}, ${half.toFixed(2)})`);
  check(Math.abs(heightHalf - 7.2) < 0.4, `JumpHeight 7.2 at Gravity 98.1: still 7.2 studs (${heightHalf.toFixed(2)})`);
  await run(`workspace.Gravity = 196.2`);
  if (fail.length) throw new Error(fail.length + ' failed');
}
