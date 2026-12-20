// Input pressed and let go between two frames (a quick tap or click, or a slow frame; runtime/input.js late()):
// scripts hear it in the frame after, and must find it held then. A key, a mouse click (and on --phone a touch tap):
// UserInputService.InputBegan sees its InputObject at Begin, a ContextActionService action bound to it hears Begin
// then End, and the release comes a frame later, in order with what followed it.
export default async function (t) {
  const fail = [];
  const check = (ok, what) => { console.log((ok ? 'ok   ' : 'FAIL ') + what); if (!ok) fail.push(what); };
  const phone = await t.eval(() => !!window.studio.controls.isTouch);
  const lua = src => t.eval(s => window.studio.vm.run('quicktaps', s), src);
  const out = () => t.logs.filter(l => l.includes('[luau]')).map(l => l.replace(/^\w+ \[luau\] /, ''));
  await t.sim(30);
  await lua(`local UIS, CAS = game:GetService("UserInputService"), game:GetService("ContextActionService")
    UIS.InputBegan:Connect(function(io) print("began", io.UserInputType.Name, io.KeyCode.Name, io.UserInputState.Name) end)
    UIS.InputEnded:Connect(function(io) print("ended", io.UserInputType.Name, io.KeyCode.Name, io.UserInputState.Name) end)
    for _, k in { Enum.KeyCode.G, Enum.UserInputType.MouseButton1, Enum.UserInputType.Touch } do
      CAS:BindAction("Quick" .. k.Name, function(_, st, io) print("cas", io.UserInputType.Name, io.KeyCode.Name, st.Name) return Enum.ContextActionResult.Sink end, false, k)
    end`);
  await t.sim(2);
  const seq = (type, key) => out().filter(l => l.includes(' ' + type + (key ? ' ' + key : ''))).join(' | ');
  if (!phone) {
    await t.page.keyboard.press('KeyG'); await t.sim(4);
    const g = seq('Keyboard', 'G');
    check(g === 'cas Keyboard G Begin | began Keyboard G Begin | cas Keyboard G End | ended Keyboard G End', `a key tapped within a frame: its action hears Begin then End; InputBegan sees it at Begin (${g})`);
    await t.page.mouse.click(400, 300); await t.sim(4);
    const m = seq('MouseButton1');
    check(m === 'cas MouseButton1 None Begin | began MouseButton1 None Begin | cas MouseButton1 None End | ended MouseButton1 None End', `a click within a frame: the same (${m})`);
    // Pressed, let go and pressed again before a frame: held through, then let go once.
    await t.page.keyboard.down('KeyG'); await t.page.keyboard.up('KeyG'); await t.page.keyboard.down('KeyG'); await t.sim(3);
    const held = await t.eval(() => window.studio.input.keys.has("G"));
    await t.page.keyboard.up('KeyG'); await t.sim(3);
    const after = await t.eval(() => window.studio.input.keys.has('G'));
    check(held && !after, `down, up, down within a frame: held, then let go by the last up (${held}, ${after})`);
  } else {
    await t.page.touchscreen.tap(640, 200); await t.sim(4);
    const tp = seq('Touch');
    check(tp === 'cas Touch None Begin | began Touch None Begin | cas Touch None End | ended Touch None End', `a touch tapped within a frame: its action hears Begin then End; InputBegan sees it at Begin (${tp})`);
  }
  check(!t.logs.some(l => /\[luau\].*(\berror\b|attempt to)/i.test(l)), 'no script errors');
  if (fail.length) throw new Error(fail.length + ' check(s) failed: ' + fail.join('; '));
}
