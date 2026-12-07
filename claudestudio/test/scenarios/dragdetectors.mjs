// DragDetectors (runtime/dragdetectors.js; classes/DragDetector.yaml, ui/3D-drag-detectors.md), dragged with the mouse (or
// a finger, with --phone): a camera looking down on blocks near the character.
// - TranslatePlane (the default): the pressed point follows the pointer in the ground plane; height kept; DragStart,
//   DragContinue, DragEnd with their arguments; DragFrame the move (no ReferenceInstance: from where it started).
// - TranslateLine along X: a diagonal drag moves it along X alone.
// - MaxDragTranslation and MinDragTranslation, against a ReferenceInstance: held within them.
// - RotateAxis about Y: a quarter circle round the block turns it about Y alone.
// - Scriptable: SetDragStyleFunction's CFrame is where it goes; AddConstraintFunction snaps; its connection's
//   Disconnect removes it.
// - PermissionPolicy Nobody: no drag; Scriptable, the function's answer decides.
// - ResponseStyle Physical, an unanchored block: pulled toward the pointer.
export default async function (t) {
  const fail = [];
  const check = (ok, what) => { console.log((ok ? 'ok   ' : 'FAIL ') + what); if (!ok) fail.push(what); };
  const run = async (src, n = 3) => { await t.eval(s => window.studio.vm.run('dd', s), src); await t.sim(n); };
  const said = tag => t.logs.filter(l => l.includes(`[luau] ${tag} `)).map(l => l.replace(new RegExp(`^.*\\[luau\\] ${tag} `), '').trim());
  const phone = await t.eval(() => matchMedia('(max-width:760px)').matches || window.studio.controls.isTouch);
  const cdp = phone ? await t.page.context().newCDPSession(t.page) : null;
  // A press at a, moved through the points, released.
  const drag = async (a, pts) => {
    if (phone) {
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: a[0], y: a[1], id: 1 }] }); await t.sim(2);
      for (const p of pts) { await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: p[0], y: p[1], id: 1 }] }); await t.sim(2); }
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await t.sim(2);
    } else {
      await t.page.mouse.move(a[0], a[1]); await t.page.mouse.down(); await t.sim(2);
      for (const p of pts) { await t.page.mouse.move(p[0], p[1], { steps: 3 }); await t.sim(2); }
      await t.page.mouse.up(); await t.sim(2);
    }
  };
  await t.sim(40);
  await run(`local root = game.Players.LocalPlayer.Character.HumanoidRootPart.Position
    local base = Vector3.new(root.X, 0, root.Z - 14) _G.ddbase = base
    local cam = workspace.CurrentCamera cam.CameraType = Enum.CameraType.Scriptable cam.FieldOfView = 50
    cam.CFrame = CFrame.lookAt(base + Vector3.new(0, 40, 0.01), base)
    -- Each block in turn at one spot, above the middle of the screen (on a phone, clear of the thumbstick's zone and the
    -- jump button, portrait or landscape); the last one goes.
    local function block(name, x, z, anchored) for _, c in workspace:GetChildren() do if c:FindFirstChildOfClass("DragDetector") or c.Name == "Ref" then c:Destroy() end end x, z = 0, -4
      local p = Instance.new("Part") p.Name = name p.Size = Vector3.new(3, 2, 3) p.Anchored = anchored ~= false
      p.CFrame = CFrame.new(base + Vector3.new(x, 1, z)) p.Color = Color3.fromRGB(230, 120, 80) p.Parent = workspace
      local d = Instance.new("DragDetector") d.Parent = p return p, d end
    _G.ddblock = block`, 4);
  // A block's top centre on the screen (viewport pixels: the page's).
  const where = async name => { await run(`local p = workspace["${name}"] local v = workspace.CurrentCamera:WorldToViewportPoint(p.Position + Vector3.new(0, p.Size.Y / 2, 0)) print("at", "${name}", v.X, v.Y)`, 1); return said('at').filter(l => l.startsWith(name + ' ')).pop().split(' ').slice(1).map(Number); };
  const pos = name => t.eval(n => { const p = window.studio.dm.workspace.children.find(c => c.props.Name === n); const cf = p.props.CFrame, o = cf.toOrientation(); return { p: [cf.x, cf.y, cf.z], o }; }, name);

  // TranslatePlane, with the events.
  await run(`local p, d = _G.ddblock("Plane", 0, 0)
    d.DragStart:Connect(function(pl, ray, view, hit, part, vr, sw) print("dstart", pl.Name, typeof(ray), typeof(view), typeof(hit), part.Name, vr, sw, math.floor(ray.Direction.Magnitude + 0.5)) end)
    d.DragContinue:Connect(function(pl, ray, view, vr, sw) _G.ddcont = (_G.ddcont or 0) + 1 end)
    d.DragEnd:Connect(function(pl) print("dend", pl.Name, _G.ddcont and _G.ddcont > 0) end)`);
  let a = await where('Plane'), p0 = await pos('Plane');
  await drag(a, [[a[0] + 60, a[1] + 30], [a[0] + 120, a[1] + 40]]);
  let b = await where('Plane'), p1 = await pos('Plane');
  const me = await t.eval(() => window.studio.dm.service('Players').props.LocalPlayer.props.Name);
  check(Math.hypot(b[0] - (a[0] + 120), b[1] - (a[1] + 40)) < 3 && Math.abs(p1.p[1] - p0.p[1]) < 1e-3, `TranslatePlane: the pressed point ends under the pointer, its height kept (${b.map(v => v.toFixed(1))} vs ${a[0] + 120}, ${a[1] + 40}; y ${p0.p[1].toFixed(3)} -> ${p1.p[1].toFixed(3)})`);
  check(said('dstart')[0] === `${me} Ray CFrame CFrame Plane nil false 1000` && said('dend')[0] === `${me} true`, `DragStart(player, cursorRay, viewFrame, hitFrame, clickedPart, nil, false); DragContinue; DragEnd(player) (${said('dstart')[0]}; ${said('dend')[0]})`);
  await run(`local d = workspace.Plane.DragDetector print("dframe", string.format("%.2f %.2f %.2f", d.DragFrame.X, d.DragFrame.Y, d.DragFrame.Z))`, 1);
  const df = said('dframe')[0].split(' ').map(Number);
  check(Math.abs(df[0] - (p1.p[0] - p0.p[0])) < 0.02 && Math.abs(df[1]) < 0.02 && Math.abs(df[2] - (p1.p[2] - p0.p[2])) < 0.02, `DragFrame: the move from where the drag started (${said('dframe')[0]})`);

  // TranslateLine along X.
  await run(`local p, d = _G.ddblock("Line", 8, 0) d.DragStyle = Enum.DragDetectorDragStyle.TranslateLine d.Axis = Vector3.new(1, 0, 0)`);
  a = await where('Line'); p0 = await pos('Line');
  await drag(a, [[a[0] + 50, a[1] + 50], [a[0] + 80, a[1] + 80]]);
  p1 = await pos('Line');
  check(Math.abs(p1.p[0] - p0.p[0]) > 2 && Math.abs(p1.p[2] - p0.p[2]) < 1e-3 && Math.abs(p1.p[1] - p0.p[1]) < 1e-3, `TranslateLine along X: a diagonal drag moves it along X alone (dx ${(p1.p[0] - p0.p[0]).toFixed(2)}, dz ${(p1.p[2] - p0.p[2]).toFixed(3)})`);

  // Limits against a reference.
  await run(`local p, d = _G.ddblock("Limited", -8, 0) local ref = Instance.new("Part") ref.Name = "Ref" ref.Anchored = true ref.Transparency = 1 ref.CanCollide = false ref.CanQuery = false ref.Size = Vector3.one ref.CFrame = p.CFrame ref.Parent = workspace
    d.ReferenceInstance = ref d.MinDragTranslation = Vector3.new(-2, 0, -2) d.MaxDragTranslation = Vector3.new(2, 0, 2)`);
  a = await where('Limited'); p0 = await pos('Limited');
  await drag(a, [[a[0] + 80, a[1] - 80], [a[0] + 150, a[1] - 120]]);
  p1 = await pos('Limited');
  check(Math.abs(Math.abs(p1.p[0] - p0.p[0]) - 2) < 0.01 && Math.abs(Math.abs(p1.p[2] - p0.p[2]) - 2) < 0.01, `MinDragTranslation..MaxDragTranslation: held 2 studs out on X and Z (${(p1.p[0] - p0.p[0]).toFixed(3)}, ${(p1.p[2] - p0.p[2]).toFixed(3)})`);

  // RotateAxis about Y: a quarter circle round its centre.
  await run(`local p, d = _G.ddblock("Spin", 0, -9) d.DragStyle = Enum.DragDetectorDragStyle.RotateAxis`);
  a = await where('Spin'); p0 = await pos('Spin');
  const r = 14;
  await drag([a[0] + r, a[1]], [[a[0] + r * Math.cos(0.4), a[1] + r * Math.sin(0.4)], [a[0] + r * Math.cos(0.8), a[1] + r * Math.sin(0.8)], [a[0], a[1] + r]]);
  p1 = await pos('Spin');
  const dy = ((p1.o[1] - p0.o[1] + 540) % 360) - 180;
  check(Math.abs(Math.abs(dy) - 90) < 4 && Math.abs(p1.o[0]) < 0.5 && Math.abs(p1.o[2]) < 0.5 && Math.hypot(p1.p[0] - p0.p[0], p1.p[2] - p0.p[2]) < 1e-3, `RotateAxis: a quarter circle turns it 90 degrees about Y alone, in place (${dy.toFixed(1)}; ${p1.o.map(v => v.toFixed(2))})`);

  // Scriptable style, and a constraint function.
  await run(`local p, d = _G.ddblock("Scripted", -8, -9) d.DragStyle = Enum.DragDetectorDragStyle.Scriptable
    d:SetDragStyleFunction(function(ray) return CFrame.new(_G.ddbase + Vector3.new(0, 6, -4)) * CFrame.Angles(0, math.rad(30), 0) end)
    _G.ddsnapper = function(f) return CFrame.new(math.floor(f.X / 4 + 0.5) * 4, f.Y, math.floor(f.Z / 4 + 0.5) * 4) end`);
  a = await where('Scripted');
  await drag(a, [[a[0] + 30, a[1] + 10]]);
  p1 = await pos('Scripted');
  await run(`print("scr", (workspace.Scripted.Position - (_G.ddbase + Vector3.new(0, 6, -4))).Magnitude < 1e-3, math.floor(workspace.Scripted.Orientation.Y + 0.5))`, 1);
  check(said('scr')[0] === 'true 30', `Scriptable: the style function's CFrame is where it goes (${said('scr')[0]})`);
  await run(`local q, e = _G.ddblock("Snapped", 0, 0) _G.ddsnap = e:AddConstraintFunction(1, _G.ddsnapper) print("ddconn", typeof(_G.ddsnap))`);
  a = await where('Snapped'); p0 = await pos('Snapped');
  await drag(a, [[a[0] + 40, a[1] + 30], [a[0] + 75, a[1] + 55]]); // (about 3.5 and 2.5 studs: to 4 and 4)
  p1 = await pos('Snapped');
  const snapped = [p1.p[0] - p0.p[0], p1.p[2] - p0.p[2]];
  check(said('ddconn')[0] === 'RBXScriptConnection' && snapped.every(v => Math.abs(v / 4 - Math.round(v / 4)) < 1e-3) && Math.hypot(...snapped) >= 4, `AddConstraintFunction: the move snapped to 4 studs; it returns a connection (${snapped.map(v => v.toFixed(3))})`);
  await run(`_G.ddsnap:Disconnect()`);
  a = await where('Snapped'); p0 = await pos('Snapped');
  await drag(a, [[a[0] + 13, a[1] + 7]]);
  p1 = await pos('Snapped');
  check([p1.p[0] - p0.p[0], p1.p[2] - p0.p[2]].some(v => Math.abs(v / 4 - Math.round(v / 4)) > 0.05), `Disconnect: no longer snapped (${(p1.p[0] - p0.p[0]).toFixed(3)}, ${(p1.p[2] - p0.p[2]).toFixed(3)})`);

  // Permission.
  for (const [name, allow] of [['Nobody', null], ['Asked', false], ['Asked', true]]) {
    if (allow === null) await run(`local p, d = _G.ddblock("Nobody", 0, 0) d.PermissionPolicy = Enum.DragDetectorPermissionPolicy.Nobody`);
    else await run(`_G.ddallow = ${allow} if not workspace:FindFirstChild("Asked") then local q, e = _G.ddblock("Asked", 0, 0) e.PermissionPolicy = Enum.DragDetectorPermissionPolicy.Scriptable
      e:SetPermissionPolicyFunction(function(player, part) print("asked", player.Name, part.Name) return _G.ddallow == true end) end`, 2);
    a = await where(name); p0 = await pos(name);
    await drag(a, [[a[0] + 30, a[1]], [a[0] + 60, a[1]]]);
    p1 = await pos(name);
    const moved = Math.hypot(p1.p[0] - p0.p[0], p1.p[2] - p0.p[2]) > 0.5;
    check(moved === (allow === true), `PermissionPolicy ${name === 'Nobody' ? 'Nobody' : 'Scriptable, the function says ' + allow}: ${moved ? 'dragged' : 'not dragged'}`);
  }
  check(said('asked').length >= 2 && said('asked')[0] === `${me} Asked`, `the permission function is asked with (player, part) (${said('asked')[0]})`);

  // Physical, unanchored: pulled toward the pointer.
  await run(`local p, d = _G.ddblock("Loose", -16, 0, false)`, 30);
  a = await where('Loose'); p0 = await pos('Loose');
  if (phone) { await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: a[0], y: a[1], id: 1 }] }); await t.sim(2); await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: a[0] - 60, y: a[1], id: 1 }] }); }
  else { await t.page.mouse.move(a[0], a[1]); await t.page.mouse.down(); await t.sim(2); await t.page.mouse.move(a[0] - 60, a[1], { steps: 3 }); }
  await t.sim(5); const mid = await pos('Loose');
  await t.sim(60); const late = await pos('Loose');
  if (phone) await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); else await t.page.mouse.up();
  await t.sim(2);
  const goal = (await where('Loose'));
  check(mid.p[0] < p0.p[0] - 0.2 && late.p[0] < mid.p[0] && Math.hypot(goal[0] - (a[0] - 60), goal[1] - a[1]) < 12, `Physical: an unanchored block pulled toward the pointer, getting there (x ${p0.p[0].toFixed(2)} -> ${mid.p[0].toFixed(2)} -> ${late.p[0].toFixed(2)}; on screen ${goal.map(v => v.toFixed(0))} vs ${a[0] - 60}, ${a[1].toFixed(0)})`);
  // By touch, a finger on a block drags it and doesn't turn the camera; the same drag on empty ground does.
  if (phone) {
    await run(`_G.ddblock("Touched", 0, 0)`);
    a = await where('Touched');
    const yaw = () => t.eval(() => window.studio.camera.yaw);
    const y0 = await yaw(); await drag(a, [[a[0] + 60, a[1]]]); const y1 = await yaw();
    await drag([a[0], a[1] + 150], [[a[0] + 60, a[1] + 150]]); const y2 = await yaw();
    check(Math.abs(y1 - y0) < 1e-6 && Math.abs(y2 - y1) > 0.1, `a touch on a DragDetector doesn't turn the camera; one on the ground does (yaw ${y0.toFixed(3)} -> ${y1.toFixed(3)} -> ${y2.toFixed(3)})`);
  }
  if (fail.length) throw new Error(fail.length + ' failed');
}
