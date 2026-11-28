// ClickDetectors (run with --place places/tools-lab.luau; runtime/mouse.js): parts with detectors near the spawn, one
// beyond MaxActivationDistance, and a Model with a detector holding a part with its own:
// - the pointer over a near one: MouseHoverEnter(player), the cursor a hand; off it: MouseHoverLeave(player);
// - a left press and release on it: MouseClick(player); a right one: RightMouseClick(player);
// - the far one: no hover, no click; the Model's part: its own detector fires, not the Model's (the deepest);
// - on a phone a tap clicks it.
export default async function (t) {
  const fail = [];
  const check = (ok, what) => { console.log((ok ? 'ok   ' : 'FAIL ') + what); if (!ok) fail.push(what); };
  const run = src => t.eval(s => window.studio.vm.run('cd', s), src);
  const logs = tag => t.logs.filter(l => l.includes(`[luau] ${tag}`)).pop() || '';
  const phone = await t.eval(() => window.studio.controls.isTouch);
  await t.sim(30);
  await run(`_G.cd = {}
    local function button(name, pos, parent) local p = Instance.new("Part"); p.Name = name; p.Anchored = true; p.Size = Vector3.new(3, 3, 1); p.CFrame = CFrame.new(pos); p.Parent = parent or workspace; return p end
    local function detect(on, tag) local d = Instance.new("ClickDetector"); d.Parent = on
      for _, e in ipairs({"MouseClick", "RightMouseClick", "MouseHoverEnter", "MouseHoverLeave"}) do d[e]:Connect(function(pl) table.insert(_G.cd, tag .. "." .. e .. ":" .. pl.Name) end) end
      return d end
    detect(button("Near", Vector3.new(3, 9, 8)), "Near")
    detect(button("Far", Vector3.new(0, 14, -40)), "Far") -- (seen between the two near ones, not behind either)
    local kiosk = Instance.new("Model"); kiosk.Name = "Kiosk"; kiosk.Parent = workspace; detect(kiosk, "Kiosk"); detect(button("Screen", Vector3.new(-3, 9, 8), kiosk), "Screen")
    local c = workspace.CurrentCamera; c.CameraType = Enum.CameraType.Scriptable; c.CFrame = CFrame.lookAt(Vector3.new(0, 8, 24), Vector3.new(0, 9, 8)) -- (the buttons up in the view, clear of a phone's thumbstick zone; the character below them)
    local function sp(p) local v = c:WorldToViewportPoint(p.Position); return string.format("%.1f,%.1f", v.X, v.Y) end
    print("pts", sp(workspace.Near), sp(workspace.Far), sp(workspace.Kiosk.Screen))`);
  await t.sim(2); await t.frames(1);
  const [near, far, screen] = logs('pts').replace(/^.*pts /, '').split(' ').map(s => s.split(',').map(Number));
  const ev = async () => { await run(`print("cdev", table.concat(_G.cd, ",")); _G.cd = {}`); await t.sim(1); return logs('cdev').replace(/^.*\] cdev ?/, ''); };
  const move = (x, y) => t.eval(([x, y]) => document.querySelector('canvas').dispatchEvent(new PointerEvent('pointermove', { pointerType: 'mouse', clientX: x, clientY: y, bubbles: true })), [x, y]);
  const click = async (x, y, button = 0) => { await t.eval(([x, y, b]) => document.querySelector('canvas').dispatchEvent(new PointerEvent('pointerdown', { pointerType: 'mouse', button: b, clientX: x, clientY: y, bubbles: true })), [x, y, button]); await t.sim(1); await t.eval(([x, y, b]) => window.dispatchEvent(new PointerEvent('pointerup', { pointerType: 'mouse', button: b, clientX: x, clientY: y, bubbles: true })), [x, y, button]); await t.sim(1); };
  const name = await t.eval(() => window.studio.players.player.props.Name);
  if (!phone) {
    await move(...near); await t.sim(2);
    const cursor = await t.eval(() => document.querySelector('canvas').style.cursor);
    check((await ev()) === `Near.MouseHoverEnter:${name}` && cursor === 'pointer', `hovering the near button: MouseHoverEnter(${name}), the cursor a hand (${cursor})`);
    await click(...near); await click(near[0], near[1], 2);
    check((await ev()) === `Near.MouseClick:${name},Near.RightMouseClick:${name}`, 'a left click: MouseClick(player); a right click: RightMouseClick(player)');
    await move(5, 70); await t.sim(2);
    check((await ev()) === `Near.MouseHoverLeave:${name}` && (await t.eval(() => document.querySelector('canvas').style.cursor)) === '', 'off it: MouseHoverLeave(player), the cursor back');
    await move(...far); await t.sim(2); await click(...far);
    check((await ev()) === '', 'the far button (beyond MaxActivationDistance 32): no hover, no click');
    await move(...screen); await t.sim(2); await click(...screen);
    const k = await ev();
    check(k === `Screen.MouseHoverEnter:${name},Screen.MouseClick:${name}`, `the Kiosk Model's Screen: its own detector, not the Model's (${k})`);
    await run(`workspace.Near.ClickDetector.MaxActivationDistance = 5`); await move(...near); await t.sim(2); await click(...near);
    check(!/Near/.test(await ev()), 'MaxActivationDistance 5 (the character 9 away): nothing');
  } else {
    const cdp = await t.page.context().newCDPSession(t.page);
    const tap = async (x, y) => { await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y, id: 1 }] }); await t.sim(2); await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await t.sim(2); };
    await tap(...near); await tap(...far);
    const k = await ev();
    check(/Near\.MouseClick/.test(k) && !/Far/.test(k), `a tap on the near button clicks it; on the far one, nothing (${k})`);
  }
  if (fail.length) throw new Error(fail.length + ' failed');
}
