// UIDragDetector (runtime/uidragdetectors.js, luau/lib_callbacks.h; classes/UIDragDetector.yaml), dragged with the mouse
// on the default place:
// - TranslatePlane, Offset response: the frame follows the pointer; DragStart, DragContinue, DragEnd; DragUDim2;
// - TranslateLine along DragAxis (1, 0): only across; MaxDragTranslation clamps; BoundingUI keeps the frame inside;
// - Rotate: a quarter turn about the centre; CustomOffset: nothing moves, DragUDim2 does; Scale: Position's scale;
// - SetDragStyleFunction (Scriptable) and AddConstraintFunction (a snap to 50 px), a frame later.
import { helpers } from '../gui-helpers.mjs';

export default async function (t) {
  const { check, done, luau, logs, box } = helpers(t);
  const all = tag => logs().filter(l => l === tag || l.startsWith(tag + ' ')).map(l => l.slice(tag.length + 1));
  await t.sim(30);
  await luau(`local g = Instance.new("ScreenGui") g.Name = "UD" g.ResetOnSpawn = false
    local function frame(name, x, y, props) local f = Instance.new("Frame") f.Name = name f.Size = UDim2.fromOffset(80, 80) f.Position = UDim2.fromOffset(x, y) f.Parent = g
      local d = Instance.new("UIDragDetector") for k, v in props or {} do d[k] = v end d.Parent = f
      d.DragStart:Connect(function() print("ev", name, "start") end) d.DragEnd:Connect(function() print("ev", name, "end") end)
      d.DragContinue:Connect(function() if not _G[name .. "c"] then _G[name .. "c"] = true print("ev", name, "continue") end end)
      return f, d end
    frame("Plane", 100, 100)
    frame("Line", 300, 100, { DragStyle = Enum.UIDragDetectorDragStyle.TranslateLine, DragAxis = Vector2.new(1, 0) })
    frame("Clamp", 500, 100, { MinDragTranslation = UDim2.fromOffset(-20, -20), MaxDragTranslation = UDim2.fromOffset(20, 20) })
    local box = Instance.new("Frame") box.Name = "Box" box.Size = UDim2.fromOffset(200, 120) box.Position = UDim2.fromOffset(700, 80) box.BackgroundTransparency = 0.8 box.Parent = g
    local _, bd = frame("Bound", 720, 100) bd.BoundingUI = box
    frame("Spin", 100, 300, { DragStyle = Enum.UIDragDetectorDragStyle.Rotate })
    frame("Custom", 300, 300, { ResponseStyle = Enum.UIDragDetectorResponseStyle.CustomOffset })
    frame("Scaled", 500, 300, { ResponseStyle = Enum.UIDragDetectorResponseStyle.Scale })
    local _, sd = frame("Script", 700, 300, { DragStyle = Enum.UIDragDetectorDragStyle.Scriptable })
    sd:SetDragStyleFunction(function(input) return UDim2.fromOffset(math.floor(input.X / 100) * 100, 300), 0 end)
    local _, cd = frame("Snap", 900, 300)
    cd:AddConstraintFunction(1, function(pos, rot) return UDim2.fromOffset(math.round(pos.X.Offset / 50) * 50, pos.Y.Offset), rot end)
    g.Parent = game.Players.LocalPlayer.PlayerGui`, 3);
  await t.frames(2);
  const prop = (name, k) => t.eval(([n, k]) => { const S = window.studio, pg = S.players.player.children.find(c => c.ClassName === 'PlayerGui'), g = pg.children.find(c => c.props.Name === 'UD'), f = g.children.find(c => c.props.Name === n); const v = k.startsWith('D.') ? f.children.find(c => c.ClassName === 'UIDragDetector').props[k.slice(2)] : f.props[k]; return v && typeof v === 'object' ? ('xs' in v ? [v.xs, v.xo, v.ys, v.yo].map(x => +x.toFixed(3)).join(',') : JSON.stringify(v)) : v; }, [name, k]);
  const drag = async (name, dx, dy, steps = 6) => {
    const b = await box(name), x = b.x + b.w / 2, y = b.y + b.h / 2;
    await t.page.mouse.move(x, y); await t.page.mouse.down(); await t.sim(1);
    for (let i = 1; i <= steps; i++) { await t.page.mouse.move(x + dx * i / steps, y + dy * i / steps); await t.sim(1); }
    await t.sim(2); await t.page.mouse.up(); await t.sim(2);
  };
  await drag('Plane', 60, 30);
  check(await prop('Plane', 'Position') === '0,160,0,130' && await prop('Plane', 'D.DragUDim2') === '0,60,0,30', `TranslatePlane: moved by (60, 30); DragUDim2 the same (${await prop('Plane', 'Position')}; ${await prop('Plane', 'D.DragUDim2')})`);
  check(all('ev').filter(e => e.startsWith('Plane')).join() === 'Plane start,Plane continue,Plane end', `DragStart, DragContinue, DragEnd (${all('ev').filter(e => e.startsWith('Plane'))})`);
  await drag('Line', 50, 40);
  check(await prop('Line', 'Position') === '0,350,0,100', `TranslateLine along (1, 0): across only (${await prop('Line', 'Position')})`);
  await drag('Clamp', 60, -60);
  check(await prop('Clamp', 'Position') === '0,520,0,80', `MaxDragTranslation / MinDragTranslation: held to +-20 (${await prop('Clamp', 'Position')})`);
  await drag('Bound', 200, 100);
  check(await prop('Bound', 'Position') === '0,820,0,120', `BoundingUI: the frame stays inside the box (${await prop('Bound', 'Position')})`);
  // A quarter turn: from the centre's right to below it.
  { const b = await box('Spin'), cx = b.x + b.w / 2, cy = b.y + b.h / 2;
    await t.page.mouse.move(cx + 30, cy); await t.page.mouse.down(); await t.sim(1);
    for (let i = 1; i <= 6; i++) { const a = Math.PI / 2 * i / 6; await t.page.mouse.move(cx + 30 * Math.cos(a), cy + 30 * Math.sin(a)); await t.sim(1); }
    await t.page.mouse.up(); await t.sim(2); }
  const rot = await prop('Spin', 'Rotation');
  check(Math.abs(rot - 90) < 2, `Rotate: a quarter turn clockwise, Rotation 90 (${rot})`);
  await drag('Custom', 40, 20);
  check(await prop('Custom', 'Position') === '0,300,0,300' && await prop('Custom', 'D.DragUDim2') === '0,40,0,20', `CustomOffset: nothing moves; DragUDim2 (0, 40, 0, 20) (${await prop('Custom', 'Position')}; ${await prop('Custom', 'D.DragUDim2')})`);
  await drag('Scaled', 64, 0);
  const sc = await prop('Scaled', 'Position'), W = await t.eval(() => innerWidth);
  check(sc.split(',')[1] === '500' && Math.abs(+sc.split(',')[0] - 64 / W) < 0.002, `Scale: Position's X scale grows by 64 / width (${sc})`);
  await drag('Script', 130, 0);
  const sp = await prop('Script', 'Position');
  check(/^0,\d+00,0,300$/.test(sp) && sp !== '0,700,0,300', `SetDragStyleFunction: where its function says (hundreds of pixels across) (${sp})`);
  await drag('Snap', 70, 0);
  check(await prop('Snap', 'Position') === '0,950,0,300', `AddConstraintFunction: snapped to 50 px (970 -> 950) (${await prop('Snap', 'Position')})`);
  check(!logs().some(l => /error|attempt/i.test(l)), `no script errors (${logs().filter(l => /error|attempt/i.test(l)).join(' | ')})`);
  done();
}
