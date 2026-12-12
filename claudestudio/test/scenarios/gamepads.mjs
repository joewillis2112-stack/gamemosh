// Gamepads (runtime/gamepad.js, input.js, controls.js; classes/UserInputService.yaml; mashup-research/
// ROBLOX_GAMEPAD_2026-12-07.md), with a stand-in pad behind navigator.getGamepads:
// - plugged in: GamepadConnected(Gamepad1), GamepadEnabled, GetConnectedGamepads, GetSupportedGamepadKeyCodes;
// - ButtonA: InputBegan (Gamepad1, ButtonA), JumpRequest, the character jumps, IsGamepadButtonDown; let go, InputEnded;
// - Thumbstick1 pushed up: InputChanged with Position (0, 1, 0), PreferredInput Gamepad, the character walks at WalkSpeed;
//   inside the 0.2 dead zone it doesn't; GetGamepadState has the stick where it is;
// - Thumbstick2 full right for a quarter second turns the camera 60 degrees;
// - a ContextActionService action on ButtonX hears it (and sinks it);
// - R1 / L1 move along the hotbar, both together unequip, ButtonR2 activates the held tool; ButtonStart opens and closes the menu;
// - a ProximityPrompt in reach is shown for Gamepad (PreferredInput), its card shows X, and ButtonX (its GamepadKeyCode) triggers it;
// - unplugged: GamepadDisconnected, GamepadEnabled false.
export default async function (t) {
  const fail = [];
  const check = (ok, what) => { console.log((ok ? 'ok   ' : 'FAIL ') + what); if (!ok) fail.push(what); };
  const run = async (src, n = 1) => { await t.eval(s => window.studio.vm.run('gp', s), src); if (n) await t.sim(n); };
  const said = tag => t.logs.filter(l => l.includes(`[luau] ${tag} `)).map(l => l.replace(/^.*\[luau\] [^ ]+ /, ''));
  const pad = async (f, n = 1) => { await t.eval(f); if (n) await t.sim(n, 'live'); }; // ('live': the harness otherwise holds the controls still)
  const B = { ButtonA: 0, ButtonB: 1, ButtonX: 2, ButtonY: 3, ButtonL1: 4, ButtonR1: 5, ButtonL2: 6, ButtonR2: 7, ButtonSelect: 8, ButtonStart: 9 };
  const press = (k, on) => t.eval(([i, on]) => { window.__pad.buttons[i] = { pressed: on, value: on ? 1 : 0 }; }, [B[k], on]);
  const root = () => t.eval(() => { const S = window.studio, m = S.dm.service('Players').props.LocalPlayer.props.Character, cf = m.children.find(c => c.props.Name === 'HumanoidRootPart').props.CFrame; return [cf.x, cf.y, cf.z]; });
  await t.sim(30);
  await run(`local U = game:GetService("UserInputService")
    U.GamepadConnected:Connect(function(g) print("conn", g.Name, U.GamepadEnabled) end) U.GamepadDisconnected:Connect(function(g) print("disc", g.Name, U.GamepadEnabled) end)
    U.InputBegan:Connect(function(i, p) if i.UserInputType ~= Enum.UserInputType.Keyboard then print("began", i.UserInputType.Name, i.KeyCode.Name, p) end end)
    U.InputEnded:Connect(function(i) if string.sub(i.UserInputType.Name, 1, 7) == "Gamepad" then print("ended", i.KeyCode.Name) end end)
    U.InputChanged:Connect(function(i) if i.KeyCode == Enum.KeyCode.Thumbstick1 then print("stick", string.format("%.2f %.2f", i.Position.X, i.Position.Y)) end end)
    U.JumpRequest:Connect(function() print("jumpreq", 1) end)`);
  await t.eval(() => { window.__pad = { index: 0, connected: true, id: 'stand-in', mapping: 'standard', buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })), axes: [0, 0, 0, 0] }; navigator.getGamepads = () => [window.__pad]; });
  await t.sim(2);
  await run(`local U = game:GetService("UserInputService") local c = U:GetConnectedGamepads() print("pads", #c, c[1] and c[1].Name, #U:GetSupportedGamepadKeyCodes(Enum.UserInputType.Gamepad1), U:GamepadSupports(Enum.UserInputType.Gamepad1, Enum.KeyCode.ButtonR2), U:GetGamepadConnected(Enum.UserInputType.Gamepad2))`);
  check(said('conn')[0] === 'Gamepad1 true' && said('pads')[0] === '1 Gamepad1 18 true false', `plugged in: GamepadConnected (${said('conn')}); ${said('pads')}`);
  // ButtonA jumps.
  const y0 = (await root())[1];
  await press('ButtonA', true); await t.sim(1, 'live');
  await run(`print("down", game:GetService("UserInputService"):IsGamepadButtonDown(Enum.UserInputType.Gamepad1, Enum.KeyCode.ButtonA))`, 0);
  let top = y0; for (let i = 0; i < 20; i++) { await t.sim(1, 'live'); top = Math.max(top, (await root())[1]); }
  await press('ButtonA', false); await t.sim(40, 'live');
  check(said('began').includes('Gamepad1 ButtonA false') && said('jumpreq').length >= 1 && said('down')[0] === 'true' && top - y0 > 3 && said('ended').includes('ButtonA'), `ButtonA: InputBegan (${said('began')}), JumpRequest, IsGamepadButtonDown (${said('down')}), the character jumps (${(top - y0).toFixed(2)}); InputEnded (${said('ended')})`);
  // Thumbstick1: inside the dead zone, then full forward.
  let p0 = await root();
  await pad(() => { window.__pad.axes = [0, -0.15, 0, 0]; }, 30);
  let p1 = await root();
  const still = Math.hypot(p1[0] - p0[0], p1[2] - p0[2]);
  await pad(() => { window.__pad.axes = [0, -1, 0, 0]; }, 30);
  p0 = await root(); await t.sim(60, 'live'); p1 = await root();
  const walked = Math.hypot(p1[0] - p0[0], p1[2] - p0[2]);
  await run(`local U = game:GetService("UserInputService") local st for _, o in U:GetGamepadState(Enum.UserInputType.Gamepad1) do if o.KeyCode == Enum.KeyCode.Thumbstick1 then st = o end end print("state", string.format("%.2f", st.Position.Y), U.PreferredInput.Name)`, 0);
  await pad(() => { window.__pad.axes = [0, 0, 0, 0]; }, 10);
  check(still < 0.05 && Math.abs(walked - 16) < 0.8 && said('stick').includes('0.00 1.00') && said('state')[0] === '1.00 Gamepad', `Thumbstick1: still inside the dead zone (${still.toFixed(3)}), full up walks at WalkSpeed (${walked.toFixed(2)} studs/s); InputChanged (0, 1); GetGamepadState and PreferredInput (${said('state')})`);
  // Thumbstick2: the camera turns.
  const yaw0 = await t.eval(() => window.studio.camera.yaw);
  await pad(() => { window.__pad.axes = [0, 0, 1, 0]; }, 15);
  const yaw1 = await t.eval(() => window.studio.camera.yaw);
  await pad(() => { window.__pad.axes = [0, 0, 0, 0]; }, 2);
  const turned = (yaw0 - yaw1) * 180 / Math.PI;
  check(Math.abs(turned - 60) < 6, `Thumbstick2 full right a quarter second: the camera turns ${turned.toFixed(1)} degrees (want 60)`);
  // ContextActionService on ButtonX.
  await run(`game:GetService("ContextActionService"):BindAction("Shoot", function(n, s, io) print("cas", n, s.Name, io.UserInputType.Name) return Enum.ContextActionResult.Sink end, false, Enum.KeyCode.ButtonX)`);
  await press('ButtonX', true); await t.sim(2); await press('ButtonX', false); await t.sim(2);
  check(said('cas').join() === 'Shoot Begin Gamepad1,Shoot End Gamepad1' && said('began').includes('Gamepad1 ButtonX true'), `ContextActionService: an action on ButtonX hears it and sinks it (${said('cas')}; ${said('began').filter(s => /ButtonX/.test(s))})`);
  // Tools on the hotbar.
  await run(`local bp = game.Players.LocalPlayer.Backpack for _, n in { "One", "Two" } do local tl = Instance.new("Tool") tl.Name = n local h = Instance.new("Part") h.Name = "Handle" h.Size = Vector3.new(1, 1, 1) h.Parent = tl tl.Activated:Connect(function() print("act", n) end) tl.Parent = bp end`, 5);
  const held = () => t.eval(() => { const c = window.studio.dm.service('Players').props.LocalPlayer.props.Character; return c.children.filter(k => k.ClassName === 'Tool').map(k => k.props.Name).join() || '-'; });
  const seq = [];
  await press('ButtonR1', true); await t.sim(6); await press('ButtonR1', false); await t.sim(2); seq.push(await held());
  await press('ButtonR1', true); await t.sim(6); await press('ButtonR1', false); await t.sim(2); seq.push(await held());
  await press('ButtonR2', true); await t.sim(2); await press('ButtonR2', false); await t.sim(2);
  await press('ButtonL1', true); await t.sim(6); await press('ButtonL1', false); await t.sim(2); seq.push(await held());
  await t.eval(([a, b]) => { window.__pad.buttons[a] = { pressed: true, value: 1 }; window.__pad.buttons[b] = { pressed: true, value: 1 }; }, [B.ButtonL1, B.ButtonR1]); await t.sim(6);
  await t.eval(([a, b]) => { window.__pad.buttons[a] = { pressed: false, value: 0 }; window.__pad.buttons[b] = { pressed: false, value: 0 }; }, [B.ButtonL1, B.ButtonR1]); await t.sim(2); seq.push(await held());
  check(seq.join(' ') === 'One Two One -' && said('act').join() === 'Two', `R1, R1, L1, then L1 with R1: ${seq.join(' ')} (want One Two One -); ButtonR2 activates the held tool (${said('act')})`);
  // ButtonStart: the menu.
  await press('ButtonStart', true); await t.sim(2); await press('ButtonStart', false); await t.sim(2);
  const opened = await t.eval(() => window.studio.menu.open);
  await press('ButtonStart', true); await t.sim(2); await press('ButtonStart', false); await t.sim(2);
  const closed = await t.eval(() => window.studio.menu.open);
  check(opened === true && closed === false, `ButtonStart opens the menu (${opened}) and closes it (${closed})`);
  // A ProximityPrompt in reach, triggered by its GamepadKeyCode (ButtonX: the action on it unbound first).
  await run(`game:GetService("ContextActionService"):UnbindAction("Shoot")
    local r = game.Players.LocalPlayer.Character.HumanoidRootPart local p = Instance.new("Part") p.Name = "Sign" p.Anchored = true p.Size = Vector3.new(2, 2, 2) p.CFrame = r.CFrame * CFrame.new(0, 0, -4) p.Parent = workspace
    local pp = Instance.new("ProximityPrompt") pp.ActionText = "Read" pp.Parent = p pp.PromptShown:Connect(function(it) print("shown", it.Name) end) pp.Triggered:Connect(function() print("trig", 1) end)`, 5);
  const label = await t.eval(() => { const S = window.studio, p = S.dm.workspace.children.find(c => c.props.Name === 'Sign').children[0], c = S.promptUI.cards.get(p); return c ? c.key.textContent : null; });
  await press('ButtonX', true); await t.sim(2); await press('ButtonX', false); await t.sim(2);
  check(said('shown')[0] === 'Gamepad' && label === 'X' && said('trig').length === 1, `a prompt shown for Gamepad (${said('shown')}), its card shows ${label}, ButtonX triggers it (${said('trig').length})`);
  // Unplugged.
  await t.eval(() => { navigator.getGamepads = () => []; }); await t.sim(2);
  check(said('disc')[0] === 'Gamepad1 false', `unplugged: GamepadDisconnected, GamepadEnabled false (${said('disc')})`);
  if (fail.length) throw new Error(fail.length + ' failed');
}
