// Gamepad GUI navigation and vibration (runtime/guinav.js, gamepad.js; classes/GuiService.yaml, GuiObject.yaml,
// HapticService.yaml), with a stand-in pad (a vibrationActuator that records its effects). A ScreenGui with a 2 x 2 grid
// of buttons (A B / C D; D's SelectionOrder -1) and a button E under it reached only by C's NextSelectionDown:
// - ButtonSelect selects the lowest SelectionOrder (D); SelectionGained fires; the mark is drawn round it;
// - DPadLeft goes to C (SelectionLost on D, SelectionGained(Left) on C); DPadDown follows C's NextSelectionDown to E;
// - Thumbstick1 up moves the selection (to C) and doesn't walk the character;
// - ButtonA clicks the selected button (Activated) and doesn't jump;
// - ButtonB lets go; hiding the selected button lets go too; GuiService:Select(the frame) picks D;
// - HapticService: IsVibrationSupported, SetMotor plays the pad's dual-rumble, GetMotor nothing before (no value at all).
export default async function (t) {
  const fail = [];
  const check = (ok, what) => { console.log((ok ? 'ok   ' : 'FAIL ') + what); if (!ok) fail.push(what); };
  const run = async (src, n = 1) => { await t.eval(s => window.studio.vm.run('nav', s), src); if (n) await t.sim(n, 'live'); };
  const said = tag => t.logs.filter(l => l.includes(`[luau] ${tag} `)).map(l => l.replace(/^.*\[luau\] [^ ]+ /, ''));
  const B = { ButtonA: 0, ButtonB: 1, ButtonSelect: 8, DPadDown: 13, DPadLeft: 14 };
  const tap = async k => { await t.eval(i => { window.__pad.buttons[i] = { pressed: true, value: 1 }; }, B[k]); await t.sim(2, 'live'); await t.eval(i => { window.__pad.buttons[i] = { pressed: false, value: 0 }; }, B[k]); await t.sim(2, 'live'); };
  const sel = () => t.eval(() => { const s = window.studio.dm.service('GuiService').props.SelectedObject; return s ? s.props.Name : '-'; });
  const rootAt = () => t.eval(() => { const c = window.studio.dm.service('Players').props.LocalPlayer.props.Character.children.find(k => k.props.Name === 'HumanoidRootPart').props.CFrame; return [c.x, c.z]; });
  await t.sim(30);
  await t.eval(() => { window.__fx = []; window.__pad = { index: 0, connected: true, buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })), axes: [0, 0, 0, 0], vibrationActuator: { effects: ['dual-rumble'], playEffect: (k, o) => { window.__fx.push(k + ':' + o.strongMagnitude); return Promise.resolve(); }, reset: () => { window.__fx.push('reset'); return Promise.resolve(); } } }; navigator.getGamepads = () => [window.__pad]; });
  await run(`local g = Instance.new("ScreenGui") g.Name = "Nav" local f = Instance.new("Frame") f.Name = "Grid" f.Size = UDim2.fromOffset(300, 300) f.Position = UDim2.fromOffset(100, 100) f.Parent = g
    local function b(n, x, y) local t = Instance.new("TextButton") t.Name = n t.Text = n t.Size = UDim2.fromOffset(100, 60) t.Position = UDim2.fromOffset(x, y) t.Parent = f
      t.SelectionGained:Connect(function(d) print("gained", n, d.Name) end) t.SelectionLost:Connect(function() print("lost", n) end) t.Activated:Connect(function() print("act", n) end) return t end
    b("A", 0, 0) b("B", 150, 0) local c = b("C", 0, 100) local d = b("D", 150, 100) local e = b("E", 0, 220) d.SelectionOrder = -1 c.NextSelectionDown = e
    g.Parent = game.Players.LocalPlayer.PlayerGui
    game:GetService("UserInputService").JumpRequest:Connect(function() print("jump", 1) end)`, 5);
  await tap('ButtonSelect');
  const mark = await t.eval(() => { const m = document.getElementById('cs-gui-selection'), S = window.studio, d = S.dm.service('GuiService').props.SelectedObject; return m && d ? { on: m.style.display !== 'none', x: parseFloat(m.style.left), w: parseFloat(m.style.width), ax: d.props.AbsolutePosition.x, aw: d.props.AbsoluteSize.x } : null; });
  check((await sel()) === 'D' && said('gained')[0] === 'D None' && mark && mark.on && Math.abs(mark.x - (mark.ax - 4)) < 1 && Math.abs(mark.w - (mark.aw + 8)) < 1, `ButtonSelect selects the lowest SelectionOrder (${await sel()}; ${said('gained')}); the mark round it (${JSON.stringify(mark)})`);
  await tap('DPadLeft'); const s1 = await sel();
  await tap('DPadDown'); const s2 = await sel();
  check(s1 === 'C' && s2 === 'E' && said('lost').slice(0, 2).join() === 'D,C' && said('gained').includes('C Left') && said('gained').includes('E Down'), `DPadLeft: D to C; DPadDown follows C's NextSelectionDown to E (${s1} ${s2}; lost ${said('lost')}; gained ${said('gained')})`);
  const p0 = await rootAt();
  await t.eval(() => { window.__pad.axes = [0, -1, 0, 0]; }); await t.sim(6, 'live'); await t.eval(() => { window.__pad.axes = [0, 0, 0, 0]; }); await t.sim(4, 'live');
  const p1 = await rootAt(), s3 = await sel();
  check(s3 === 'C' && Math.hypot(p1[0] - p0[0], p1[1] - p0[1]) < 0.05, `Thumbstick1 up moves the selection to C (${s3}) and the character stays (${Math.hypot(p1[0] - p0[0], p1[1] - p0[1]).toFixed(3)})`);
  await tap('ButtonA');
  check(said('act').join() === 'C' && !said('jump').length, `ButtonA clicks C (${said('act')}), no jump (${said('jump').length})`);
  await tap('ButtonB'); const s4 = await sel();
  const markOff = await t.eval(() => document.getElementById('cs-gui-selection').style.display === 'none');
  await run(`game:GetService("GuiService"):Select(game.Players.LocalPlayer.PlayerGui.Nav.Grid)`, 2); const s5 = await sel();
  await run(`game.Players.LocalPlayer.PlayerGui.Nav.Grid.D.Visible = false`, 3); const s6 = await sel();
  check(s4 === '-' && markOff && s5 === 'D' && s6 === '-', `ButtonB lets go (${s4}, mark hidden ${markOff}); GuiService:Select(Grid) picks D (${s5}); D hidden lets go (${s6})`);
  await run(`local H = game:GetService("HapticService") print("hap", H:IsVibrationSupported(Enum.UserInputType.Gamepad1), H:IsMotorSupported(Enum.UserInputType.Gamepad1, Enum.VibrationMotor.Large), H:IsMotorSupported(Enum.UserInputType.Gamepad1, Enum.VibrationMotor.LeftHand), H:GetMotor(Enum.UserInputType.Gamepad1, Enum.VibrationMotor.Large))
    H:SetMotor(Enum.UserInputType.Gamepad1, Enum.VibrationMotor.Large, 0.5) print("hap", H:GetMotor(Enum.UserInputType.Gamepad1, Enum.VibrationMotor.Large))`, 2);
  await run(`game:GetService("HapticService"):SetMotor(Enum.UserInputType.Gamepad1, Enum.VibrationMotor.Large, 0)`, 2);
  const fx = await t.eval(() => window.__fx);
  check(said('hap').join('|') === 'true true false|0.5' && fx[0] === 'dual-rumble:0.5' && fx[fx.length - 1] === 'reset', `HapticService: supported, Large yes and LeftHand no, GetMotor nothing before (${said('hap').join(' | ')}); SetMotor rumbles, 0 resets (${fx})`);
  if (fail.length) throw new Error(fail.length + ' failed');
}
