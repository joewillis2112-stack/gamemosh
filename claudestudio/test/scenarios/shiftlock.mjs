// Shift-lock and UserGameSettings.RotationType in play (runtime/input.js, runtime/camera.js; Roblox's MouseLockController
// and CameraUtils, as its PlayerModule does them):
// - Shift turns it on: the mouse locked at the centre (MouseBehavior LockCenter), RotationType CameraRelative, the
//   camera's focus 1.75 studs to its right, our centre mark shown; the character turns with the camera and keeps facing
//   its way while walking sideways;
// - Shift again: off, RotationType back to MovementRelative, the character turns to face the way it walks;
// - a ContextActionService action bound to LeftShift that sinks it keeps Shift-lock off; so does DevEnableMouseLock false;
// - a script's RotationType CameraRelative alone turns the character with the camera too;
// - UserInputService.MouseIcon is the 3D view's cursor (its centre the hotspot), and is drawn at the centre while locked.
export default async function (t) {
  const fail = [];
  const check = (ok, what) => { console.log((ok ? 'ok   ' : 'FAIL ') + what); if (!ok) fail.push(what); };
  const lua = src => t.eval(s => window.studio.vm.run('shiftlock', s), src);
  const out = () => t.logs.filter(l => l.includes('[luau]')).map(l => l.replace(/^\w+ \[luau\] /, ''));
  const line = p => out().filter(l => l.startsWith(p + ' ')).pop() || '';
  const state = () => t.eval(() => {
    const s = window.studio, c = s.camera, p = s.player, g = s.dm.userGameSettings(), u = s.dm.service('UserInputService');
    const tg = c.cam.target, h = p.holder.position, y = c.yaw;
    const right = [Math.cos(y), -Math.sin(y)]; // (the camera's right, flat: look is -(sin y, cos y), right = look x up)
    const side = (tg.x - h.x) * right[0] + (tg.z - h.z) * right[1];
    const diff = Math.atan2(Math.sin(p.yaw - (y + Math.PI)), Math.cos(p.yaw - (y + Math.PI)));
    const mark = [...document.body.children].some(e => e.style && e.style.borderRadius === '50%' && e.style.display === 'block' && e.style.position === 'fixed');
    return { locked: !!c.mouseLocked, rt: g.props.RotationType.name || g.props.RotationType, mb: u.props.MouseBehavior.name || u.props.MouseBehavior, side, diff, mark };
  });
  const turn = d => t.eval(d => { window.studio.camera.yaw += d; }, d);
  await t.sim(30);
  await t.page.mouse.move(640, 360);
  const s0 = await state();
  check(!s0.locked && s0.rt === 'MovementRelative' && Math.abs(s0.side) < 0.05, `at first: off, MovementRelative, the focus over the character (${JSON.stringify(s0)})`);
  await t.page.keyboard.press('ShiftLeft'); await t.sim(4);
  const s1 = await state();
  check(s1.locked && s1.rt === 'CameraRelative' && s1.mb === 'LockCenter' && Math.abs(s1.side - 1.75) < 0.05 && s1.mark, `Shift: on, CameraRelative, the mouse at the centre, the focus 1.75 to the camera's right, our mark shown (${JSON.stringify(s1)})`);
  await turn(1); await t.sim(10);
  const s2 = await state();
  check(Math.abs(s2.diff) < 0.05, `the camera turned, the character turns with it (${s2.diff.toFixed(3)} rad off)`);
  await t.sim(40, { move: [1, 0] });
  const s3 = await state();
  check(Math.abs(s3.diff) < 0.05, `walking sideways, it keeps facing the camera's way (${s3.diff.toFixed(3)})`);
  await t.page.keyboard.press('ShiftLeft'); await t.sim(4);
  const s4 = await state();
  await t.sim(40, { move: [1, 0] });
  const s5 = await state();
  check(!s4.locked && s4.rt === 'MovementRelative' && !s4.mark && Math.abs(Math.abs(s5.diff) - Math.PI / 2) < 0.2, `Shift again: off, MovementRelative back; walking sideways it turns to face the way it walks (${JSON.stringify(s4)}; ${s5.diff.toFixed(2)})`);
  // A game's own LeftShift action that sinks the key: no Shift-lock.
  await lua(`game:GetService("ContextActionService"):BindAction("Sprint", function(_, st) if st == Enum.UserInputState.Begin then print("sprint") end return Enum.ContextActionResult.Sink end, false, Enum.KeyCode.LeftShift)`);
  await t.sim(2);
  await t.page.keyboard.press('ShiftLeft'); await t.sim(6);
  const s6 = await state();
  check(!s6.locked && out().includes('sprint'), `a ContextActionService action on LeftShift that sinks it: the game's action runs, Shift-lock stays off (${s6.locked}; ${out().includes('sprint')})`);
  await lua(`game:GetService("ContextActionService"):UnbindAction("Sprint") game.Players.LocalPlayer.DevEnableMouseLock = false`);
  await t.sim(2);
  await t.page.keyboard.press('ShiftLeft'); await t.sim(6);
  const s7 = await state();
  check(!s7.locked, `DevEnableMouseLock false: Shift does nothing (${s7.locked})`);
  // A script's RotationType alone.
  await lua(`UserSettings():GetService("UserGameSettings").RotationType = Enum.RotationType.CameraRelative`);
  await turn(-1.5); await t.sim(20);
  const s8 = await state();
  check(s8.rt === 'CameraRelative' && Math.abs(s8.diff) < 0.05, `a script setting RotationType CameraRelative: the character turns with the camera (${s8.rt}, ${s8.diff.toFixed(3)})`);
  // UserInputService.MouseIcon: the 3D view's cursor, its centre the hotspot; locked at the centre, drawn there instead of
  // our mark.
  await lua(`UserSettings():GetService("UserGameSettings").RotationType = Enum.RotationType.MovementRelative game.Players.LocalPlayer.DevEnableMouseLock = true
    game:GetService("UserInputService").MouseIcon = "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='32' height='24'%3E%3Crect width='32' height='24' fill='%23E36B45'/%3E%3C/svg%3E"`);
  await t.sim(10); await t.page.waitForTimeout(150); await t.sim(2); // (t.sim's frames run in one call: the image's size comes after it)
  const cur = await t.eval(() => document.getElementById('c').style.cursor);
  check(/url\(.*\) 16 12, auto/.test(cur), `MouseIcon: the view's cursor, centred on the image's middle (${cur.slice(-24)})`);
  await t.page.keyboard.press('ShiftLeft'); await t.sim(4);
  const centre = await t.eval(() => { const im = [...document.querySelectorAll('img')].find(e => e.style.position === 'fixed' && e.style.left === '50%'); const ring = [...document.body.children].some(e => e.style && e.style.borderRadius === '50%' && e.style.display === 'block' && e.style.position === 'fixed'); return { img: !!im && im.style.display === 'block', ring }; });
  check(centre.img && !centre.ring, `Shift-lock with a MouseIcon: the icon at the centre, not our mark (${JSON.stringify(centre)})`);
  check(!t.logs.some(l => /\[luau\].*(\berror\b|attempt to)/i.test(l)), 'no script errors');
  if (fail.length) throw new Error(fail.length + ' check(s) failed: ' + fail.join('; '));
}
