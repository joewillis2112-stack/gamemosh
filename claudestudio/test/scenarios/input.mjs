// UserInputService (runtime/input.js), driven by the browser's own input (CDP / Playwright):
// desktop:
// - a key: InputBegan(Keyboard, E, Begin, not processed) then InputEnded with the same object at End; IsKeyDown and
//   GetKeysPressed while it's held; LastInputTypeChanged(Keyboard); Space fires JumpRequest; IsModifierKeyDown(Shift);
// - typing into a focused TextBox: processed; TextBoxFocused / TextBoxFocusReleased(box);
// - the mouse: MouseMovement (Position under the top bar, Delta 0 while free), MouseButton1 Begin / End with
//   IsMouseButtonPressed, the wheel (MouseWheel, Position.Z +1 forward); a press on a TextButton is processed;
//   GetMouseLocation in window pixels;
// - MouseBehavior LockCenter: GetMouseLocation the centre, movement gives Delta and GetMouseDelta and turns the camera;
//   Default again: movement doesn't turn it; MouseIconEnabled false hides the cursor;
// - the camera's overrides: LockCurrentPosition while the right button is held, LockCenter in first person, restored;
//   a GuiButton with Modal shown frees the mouse in first person.
// phone:
// - a touch in the view: InputBegan(Touch, not processed), TouchStarted, TouchMoved with Delta, TouchEnded; a quick one
//   TouchTap and TouchTapInWorld; on the jump button: processed and JumpRequest; in the thumbstick zone: processed;
// - TouchEnabled true, KeyboardEnabled false, PreferredInput Touch.
export default async function (t) {
  const fail = [];
  const check = (ok, what) => { console.log((ok ? 'ok   ' : 'FAIL ') + what); if (!ok) fail.push(what); };
  const run = src => t.eval(s => window.studio.vm.run('uis', s), src);
  const logs = tag => (t.logs.filter(l => l.includes(`[luau] ${tag} `)).pop() || '').replace(new RegExp(`^.*\\[luau\\] ${tag} ?`), '');
  const phone = await t.eval(() => window.studio.controls.isTouch);
  await t.sim(30);
  await run(`_G.ev = {}
    local UIS = game:GetService("UserInputService")
    local function rec(name) return function(i, gp)
      table.insert(_G.ev, string.format("%s:%s:%s:%s:%s:%.0f,%.0f,%.0f:%.0f,%.0f", name, i.UserInputType.Name, i.KeyCode.Name, i.UserInputState.Name, tostring(gp), i.Position.X, i.Position.Y, i.Position.Z, i.Delta.X, i.Delta.Y))
      if name == "B" and i.UserInputType == Enum.UserInputType.Keyboard then _G.lastKey = i end
      if name == "E" and i.UserInputType == Enum.UserInputType.Keyboard then table.insert(_G.ev, "same:" .. tostring(i == _G.lastKey)) end
    end end
    UIS.InputBegan:Connect(rec("B")); UIS.InputChanged:Connect(rec("C")); UIS.InputEnded:Connect(rec("E"))
    UIS.JumpRequest:Connect(function() table.insert(_G.ev, "jump") end)
    UIS.LastInputTypeChanged:Connect(function(k) table.insert(_G.ev, "last:" .. k.Name) end)
    UIS.TextBoxFocused:Connect(function(b) table.insert(_G.ev, "focused:" .. b.Name) end)
    UIS.TextBoxFocusReleased:Connect(function(b) table.insert(_G.ev, "released:" .. b.Name) end)
    UIS.TouchStarted:Connect(function(i, gp) table.insert(_G.ev, "tstart:" .. tostring(gp)) end)
    UIS.TouchMoved:Connect(function(i, gp) table.insert(_G.ev, string.format("tmove:%.0f", i.Delta.X)) end)
    UIS.TouchEnded:Connect(function(i, gp) table.insert(_G.ev, "tend") end)
    UIS.TouchTap:Connect(function(ps, gp) table.insert(_G.ev, string.format("tap:%d:%s", #ps, tostring(gp))) end)
    UIS.TouchTapInWorld:Connect(function(p, ui) table.insert(_G.ev, "tapworld:" .. tostring(ui)) end)
    print("uisflags", UIS.TouchEnabled, UIS.KeyboardEnabled, UIS.MouseEnabled, UIS.PreferredInput.Name, UIS:GetStringForKeyCode(Enum.KeyCode.Q), UIS:GetStringForKeyCode(Enum.KeyCode.LeftControl, Enum.KeyCodeStringFormat.Abbreviated))`);
  await t.sim(1);
  const ev = async () => { await run(`print("uisev", table.concat(_G.ev, " ")); _G.ev = {}`); await t.sim(1); return logs('uisev'); };
  const ask = async src => { await run(`print("uisask", ${src})`); await t.sim(1); return logs('uisask'); };
  const cdp = await t.page.context().newCDPSession(t.page);
  const W = await t.eval(() => innerWidth), H = await t.eval(() => innerHeight);
  if (!phone) {
    check(logs('uisflags') === 'false true true KeyboardAndMouse Q LCtrl', `desktop: TouchEnabled false, KeyboardEnabled and MouseEnabled true, PreferredInput KeyboardAndMouse; GetStringForKeyCode Q "Q", LeftControl abbreviated "LCtrl" (${logs('uisflags')})`);
    await t.page.keyboard.down('KeyE'); await t.sim(1);
    const held = await ask(`UIS:IsKeyDown(Enum.KeyCode.E), #UIS:GetKeysPressed(), UIS:GetLastInputType().Name`.replace(/UIS/g, 'game:GetService("UserInputService")'));
    await t.page.keyboard.up('KeyE'); await t.sim(1);
    let k = await ev();
    check(held === 'true 1 Keyboard', `E held: IsKeyDown true, GetKeysPressed 1, GetLastInputType Keyboard (${held})`);
    check(/B:Keyboard:E:Begin:false/.test(k) && /E:Keyboard:E:End:false/.test(k) && /same:true/.test(k) && /last:Keyboard/.test(k), `E: InputBegan (Keyboard, E, Begin, not processed), LastInputTypeChanged, InputEnded with the same object at End (${k})`);
    await run(`game.Players.LocalPlayer.DevEnableMouseLock = false`); await t.sim(1); // (Shift would turn Shift-lock on, the mouse then held at the centre: test/scenarios/shiftlock.mjs)
    await t.page.keyboard.down('ShiftLeft'); await t.sim(1);
    const mod = await ask(`game:GetService("UserInputService"):GetKeysPressed()[1]:IsModifierKeyDown(Enum.ModifierKey.Shift)`);
    await t.page.keyboard.up('ShiftLeft');
    await t.page.keyboard.press('Space'); await t.sim(2);
    k = await ev();
    check(mod === 'true' && /jump/.test(k), `IsModifierKeyDown(Shift) with LeftShift held (${mod}); Space fires JumpRequest`);
    // Typing into a TextBox: processed.
    await run(`local g = Instance.new("ScreenGui"); g.Name = "UisGui"; g.Parent = game.Players.LocalPlayer.PlayerGui
      local b = Instance.new("TextBox"); b.Name = "Field"; b.Size = UDim2.fromOffset(200, 40); b.Position = UDim2.fromOffset(20, 200); b.Parent = g
      local btn = Instance.new("TextButton"); btn.Name = "Btn"; btn.Size = UDim2.fromOffset(100, 40); btn.Position = UDim2.fromOffset(20, 300); btn.Parent = g
      b:CaptureFocus()`);
    await t.sim(3);
    await t.page.keyboard.down('KeyA'); await t.sim(1); await t.page.keyboard.up('KeyA'); await t.sim(1); // (held a frame: a deferred InputBegan handler reads the object as it is when it runs)
    await run(`game.Players.LocalPlayer.PlayerGui.UisGui.Field:ReleaseFocus()`); await t.sim(2);
    k = await ev();
    check(/focused:Field/.test(k) && /B:Keyboard:A:Begin:true/.test(k) && /released:Field/.test(k), `typing into a focused TextBox: processed; TextBoxFocused / TextBoxFocusReleased(Field) (${k})`);
    // The mouse.
    let lastAt = [0, 0];
    const mouse = (type, x, y, extra = {}) => { lastAt = [x, y]; return cdp.send('Input.dispatchMouseEvent', { type, x, y, ...extra }); };
    await mouse('mouseMoved', 400, 300); await t.sim(1); await mouse('mouseMoved', 420, 310); await t.sim(1);
    await mouse('mousePressed', 420, 310, { button: 'left', buttons: 1, clickCount: 1 }); await t.sim(1);
    const btnDown = await ask(`game:GetService("UserInputService"):IsMouseButtonPressed(Enum.UserInputType.MouseButton1), game:GetService("UserInputService"):GetMouseLocation()`);
    await mouse('mouseReleased', 420, 310, { button: 'left', buttons: 0, clickCount: 1 }); await t.sim(1);
    await mouse('mouseWheel', 420, 310, { deltaX: 0, deltaY: -100 }); await t.sim(1);
    k = await ev();
    check(/C:MouseMovement:None:Change:false:420,252,0:0,0/.test(k), `a mouse move: InputChanged(MouseMovement, Change) at (420, 252) under the top bar, Delta 0 while free (${k.slice(0, 300)})`);
    check(/B:MouseButton1:None:Begin:false:420,252/.test(k) && /E:MouseButton1:None:End:false:420,252/.test(k) && btnDown === 'true 420, 310', `a left press and release: MouseButton1 Begin / End; IsMouseButtonPressed while down; GetMouseLocation (420, 310) in window pixels (${btnDown})`);
    check(/C:MouseWheel:None:Change:false:420,252,1/.test(k), 'the wheel forward: InputChanged(MouseWheel) with Position.Z +1');
    await mouse('mousePressed', 60, 378, { button: 'left', buttons: 1, clickCount: 1 }); await t.sim(1);
    await mouse('mouseReleased', 60, 378, { button: 'left', buttons: 0, clickCount: 1 }); await t.sim(1);
    k = await ev();
    check(/B:MouseButton1:None:Begin:true/.test(k), `a press on a TextButton: processed (${k.slice(0, 200)})`);
    // GuiObjects' own events: a plain Frame hears the mouse over it (MouseEnter / MouseMoved / MouseLeave with window
    // x, y; InputBegan / InputEnded with the same InputObject) and lets presses through (not processed); an Active one sinks them.
    await run(`local g = game.Players.LocalPlayer.PlayerGui.UisGui
      local function frame(name, x, active) local f = Instance.new("Frame"); f.Name = name; f.Size = UDim2.fromOffset(100, 60); f.Position = UDim2.fromOffset(x, 400); f.Active = active; f.Parent = g
        for _, e in ipairs({"MouseEnter", "MouseLeave", "MouseMoved"}) do f[e]:Connect(function(x, y) table.insert(_G.ev, name .. "." .. e .. ":" .. x .. "," .. y) end) end
        for _, e in ipairs({"InputBegan", "InputEnded"}) do f[e]:Connect(function(i) table.insert(_G.ev, name .. "." .. e .. ":" .. i.UserInputType.Name) end) end
      end
      frame("Panel", 300, false); frame("Shield", 500, true)`);
    await t.sim(3); await ev();
    await mouse('mouseMoved', 350, 480); await t.sim(1);
    await mouse('mousePressed', 350, 480, { button: 'left', buttons: 1, clickCount: 1 }); await t.sim(1);
    await mouse('mouseReleased', 350, 480, { button: 'left', buttons: 0, clickCount: 1 }); await t.sim(1);
    k = await ev();
    check(/Panel\.MouseEnter:350,480/.test(k) && /Panel\.MouseMoved:350,480/.test(k) && /Panel\.InputBegan:MouseButton1/.test(k) && /Panel\.InputEnded:MouseButton1/.test(k) && /B:MouseButton1:None:Begin:false/.test(k),
      `a Frame: MouseEnter / MouseMoved (350, 480), InputBegan / InputEnded(MouseButton1); not Active, the press isn't processed (${k})`);
    await mouse('mouseMoved', 550, 480); await t.sim(1);
    await mouse('mousePressed', 550, 480, { button: 'left', buttons: 1, clickCount: 1 }); await t.sim(1);
    await mouse('mouseReleased', 550, 480, { button: 'left', buttons: 0, clickCount: 1 }); await t.sim(1);
    k = await ev();
    check(/Panel\.MouseLeave:550,480/.test(k) && /Shield\.MouseEnter:550,480/.test(k) && /Shield\.InputBegan:MouseButton1/.test(k) && /B:MouseButton1:None:Begin:true/.test(k),
      `moving on: Panel MouseLeave, Shield MouseEnter; the Active Shield sinks the press (processed) (${k})`);
    // Locked.
    const yaw = () => t.eval(() => window.studio.camera.yaw);
    await run(`game:GetService("UserInputService").MouseBehavior = Enum.MouseBehavior.LockCenter`); await t.sim(2);
    const centre = await ask(`game:GetService("UserInputService"):GetMouseLocation()`);
    const y0 = await yaw();
    await mouse('mouseMoved', lastAt[0] + 30, lastAt[1]); await t.sim(1); // (30 px right of where it was: CDP's movementX)
    const delta = await ask(`game:GetService("UserInputService"):GetMouseDelta()`);
    const y1 = await yaw();
    k = await ev();
    check(centre === `${W / 2}, ${H / 2}`, `LockCenter: GetMouseLocation the centre (${centre})`);
    check(/C:MouseMovement:None:Change:false:\d+,\d+,0:30,0/.test(k) && /^30, 0/.test(delta) && Math.abs(y1 - y0) > 0.1, `locked, a 30 px move: Delta (30, 0), GetMouseDelta (30, 0) the frame after (${delta}), and the camera turns (${(y1 - y0).toFixed(3)} rad)`);
    await run(`game:GetService("UserInputService").MouseBehavior = Enum.MouseBehavior.Default; game:GetService("UserInputService").MouseIconEnabled = false`); await t.sim(2);
    const y2 = await yaw(); await mouse('mouseMoved', 480, 310); await t.sim(1);
    const y3 = await yaw(), nocursor = await t.eval(() => document.querySelector('canvas').classList.contains('cs-nocursor'));
    check(Math.abs(y3 - y2) < 1e-6 && nocursor, `Default again: movement doesn't turn the camera; MouseIconEnabled false hides the cursor (${nocursor})`);
    await run(`game:GetService("UserInputService").MouseIconEnabled = true`);
    // The camera's overrides.
    await mouse('mousePressed', 480, 310, { button: 'right', buttons: 2, clickCount: 1 }); await t.sim(2);
    const during = await ask(`game:GetService("UserInputService").MouseBehavior.Name`);
    await mouse('mouseReleased', 480, 310, { button: 'right', buttons: 0, clickCount: 1 }); await t.sim(2);
    const after = await ask(`game:GetService("UserInputService").MouseBehavior.Name`);
    await t.eval(() => { const c = window.studio.camera; c.zoom = c.z = 0.5; }); await t.sim(2);
    const fp = await ask(`game:GetService("UserInputService").MouseBehavior.Name`);
    // GuiButton.Modal: shown in first person, the mouse isn't locked (MouseBehavior stays LockCenter); hidden, it is again.
    const locks = () => t.eval(() => [window.studio.input.wantsLock(), window.studio.input.turnsCamera()].join(' '));
    const fpLock = await locks();
    await run(`local g = Instance.new("ScreenGui") g.Name = "ModalGui" local b = Instance.new("TextButton") b.Name = "Shop" b.Modal = true b.Size = UDim2.fromOffset(100, 40) b.Parent = g g.Parent = game.Players.LocalPlayer.PlayerGui`); await t.sim(2);
    const modalLock = await locks(), modalBehavior = await ask(`game:GetService("UserInputService").MouseBehavior.Name`);
    await run(`game.Players.LocalPlayer.PlayerGui.ModalGui.Shop.Visible = false`); await t.sim(2);
    const hiddenLock = await locks();
    await run(`game.Players.LocalPlayer.PlayerGui.ModalGui:Destroy()`); await t.sim(1);
    check(fpLock === 'true true' && modalLock === 'false false' && modalBehavior === 'LockCenter' && hiddenLock === 'true true', `GuiButton.Modal shown frees the mouse in first person (MouseBehavior still ${modalBehavior}); hidden, it locks again (${fpLock}; ${modalLock}; ${hiddenLock})`);
    await t.eval(() => { const c = window.studio.camera; c.zoom = c.z = 12; }); await t.sim(2);
    const back = await ask(`game:GetService("UserInputService").MouseBehavior.Name`);
    check(during === 'LockCurrentPosition' && after === 'Default' && fp === 'LockCenter' && back === 'Default', `the camera: LockCurrentPosition while the right button turns the view (${during}), then ${after}; LockCenter in first person (${fp}), then ${back}`);
  } else {
    check(logs('uisflags').startsWith('true false false Touch'), `phone: TouchEnabled true, KeyboardEnabled and MouseEnabled false, PreferredInput Touch (${logs('uisflags')})`);
    const touch = (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts });
    const x = W * 0.6, y = H * 0.3;
    await touch('touchStart', [{ x, y, id: 1 }]); await t.sim(1);
    await touch('touchMove', [{ x: x + 40, y, id: 1 }]); await t.sim(1);
    await touch('touchEnd', []); await t.sim(1);
    let k = await ev();
    check(/B:Touch:None:Begin:false/.test(k) && /tstart:false/.test(k) && /tmove:40/.test(k) && /E:Touch:None:End:false/.test(k) && /tend/.test(k) && !/tap:/.test(k), `a drag in the view: InputBegan(Touch, not processed), TouchStarted, TouchMoved (Delta 40), TouchEnded; not a tap (${k})`);
    await touch('touchStart', [{ x, y, id: 2 }]); await t.page.waitForTimeout(40); await touch('touchEnd', []); await t.sim(2); // (begun and ended between frames: the end comes a frame later, runtime/input.js late())
    k = await ev();
    check(/tap:1:false/.test(k) && /tapworld:false/.test(k), `a quick touch: TouchTap({one}, false), TouchTapInWorld (${k})`);
    const jb = await t.eval(() => { const r = window.studio.controls.jumpBtn.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; });
    await touch('touchStart', [{ x: jb[0], y: jb[1], id: 3 }]); await t.sim(1); await touch('touchEnd', []); await t.sim(1);
    k = await ev();
    check(/B:Touch:None:Begin:true/.test(k) && /jump/.test(k), `the jump button: processed, JumpRequest (${k})`);
    await touch('touchStart', [{ x: W * 0.3, y: H * 0.85, id: 4 }]); await t.sim(1); await touch('touchEnd', []); await t.sim(1);
    k = await ev();
    check(/B:Touch:None:Begin:true/.test(k), `a touch in the thumbstick zone: processed (${k})`);
  }
  if (fail.length) throw new Error(fail.length + ' failed');
}
