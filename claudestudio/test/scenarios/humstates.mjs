// Humanoid states (runtime/humevents.js robloxState; Humanoid GetState / ChangeState / SetStateEnabled in
// web/datamodel.js): standing is Running; a jump goes Jumping, Freefall, Landed, Running (StateChanged with
// EnumItems); SetStateEnabled(Jumping, false) stops jumps (StateEnabledChanged, GetStateEnabled); ChangeState(Jumping)
// jumps; SetStateEnabled(Dead, false) keeps a Humanoid at Health 0 alive; ChangeState(Dead) kills (Died, Dead).
export default async function (t) {
  const fail = [];
  const check = (ok, what) => { console.log((ok ? 'ok   ' : 'FAIL ') + what); if (!ok) fail.push(what); };
  const run = src => t.eval(s => window.studio.vm.run('hs', s), src);
  const logs = tag => (t.logs.filter(l => l.includes(`[luau] ${tag} `) || l.endsWith(`[luau] ${tag}`)).pop() || '').replace(new RegExp(`^.*\\[luau\\] ${tag} ?`), '');
  const ask = async src => { await run(`print("hsask", ${src})`); await t.sim(1); return logs('hsask'); };
  const y = () => t.eval(() => window.studio.player.holder.position.y);
  await t.sim(60);
  await run(`_G.sc = {} local h = game.Players.LocalPlayer.Character:WaitForChild("Humanoid") _G.h = h
    h.StateChanged:Connect(function(o, n) table.insert(_G.sc, n.Name) end)
    h.StateEnabledChanged:Connect(function(s, on) table.insert(_G.sc, "enabled:" .. s.Name .. "=" .. tostring(on)) end)
    h.Died:Connect(function() table.insert(_G.sc, "Died") end)`);
  await t.sim(5);
  check((await ask('_G.h:GetState().Name')) === 'Running', 'standing on the floor: Running');
  const y0 = await y();
  await t.sim(2, { move: [0, 0], jump: true }); await t.sim(90);
  const seq = await ask('table.concat(_G.sc, ",")');
  check(seq === 'Jumping,Freefall,Landed,Running', `a jump: Jumping, Freefall, Landed, Running (${seq})`);
  await run(`_G.sc = {} _G.h:SetStateEnabled(Enum.HumanoidStateType.Jumping, false)`); await t.sim(2);
  let top = y0; for (let i = 0; i < 20; i++) { await t.sim(2, { move: [0, 0], jump: true }); top = Math.max(top, await y()); }
  await t.sim(30);
  const off = await ask('_G.h:GetStateEnabled(Enum.HumanoidStateType.Jumping), table.concat(_G.sc, ",")');
  check(top - y0 < 0.05 && off === 'false enabled:Jumping=false', `Jumping disabled: holding jump doesn't leave the floor (rose ${(top - y0).toFixed(2)}); StateEnabledChanged, GetStateEnabled false (${off})`);
  await run(`_G.sc = {} _G.h:SetStateEnabled(Enum.HumanoidStateType.Jumping, true) _G.h:ChangeState(Enum.HumanoidStateType.Jumping)`);
  let top2 = y0; for (let i = 0; i < 15; i++) { await t.sim(2); top2 = Math.max(top2, await y()); }
  await t.sim(60);
  check(top2 - y0 > 3, `ChangeState(Jumping) jumps (rose ${(top2 - y0).toFixed(2)})`);
  await run(`_G.sc = {} _G.h:SetStateEnabled(Enum.HumanoidStateType.Dead, false) _G.h.Health = 0`); await t.sim(20);
  const alive = await ask('_G.h:GetState().Name, table.concat(_G.sc, ","), _G.h.Health');
  check(/^Running /.test(alive) && !/Died/.test(alive), `Dead disabled: Health 0 and still alive (${alive})`);
  await run(`_G.h:SetStateEnabled(Enum.HumanoidStateType.Dead, true) _G.h.Health = 50 _G.sc = {} _G.h:ChangeState(Enum.HumanoidStateType.Dead)`); await t.sim(10);
  const dead = await ask('_G.h:GetState().Name, table.concat(_G.sc, ",")');
  check(/^Dead /.test(dead) && /Died/.test(dead), `ChangeState(Dead): Died, GetState Dead (${dead})`);
  if (fail.length) throw new Error(fail.length + ' failed');
}
