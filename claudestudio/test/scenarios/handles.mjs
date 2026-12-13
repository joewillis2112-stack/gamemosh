// Handles and ArcHandles (runtime/handles.js; classes/Handles.yaml, ArcHandles.yaml) in the local player's PlayerGui,
// adorning a part, driven with the mouse on the default place:
// - Handles (Movement): the Right handle drawn beyond the part's right face; MouseEnter(Right) over it,
//   MouseButton1Down(Right), MouseDrag(Right, distance) growing as the mouse moves right, MouseButton1Up(Right);
// - ArcHandles: dragging the Y ring fires MouseDrag(Y, angle, deltaRadius) with an angle;
// - a golden of the look.
import { helpers } from '../gui-helpers.mjs';

export default async function (t) {
  const { check, done, luau, logs } = helpers(t);
  const all = tag => logs().filter(l => l === tag || l.startsWith(tag + ' ')).map(l => l.slice(tag.length + 1));
  await t.sim(30);
  await luau(`local p = Instance.new("Part") p.Name = "Target" p.Anchored = true p.Size = Vector3.new(4, 4, 4) p.CFrame = CFrame.new(0, 8, -14) p.Parent = workspace
    local h = Instance.new("Handles") h.Name = "Move" h.Style = Enum.HandlesStyle.Movement h.Adornee = p h.Faces = Faces.new(Enum.NormalId.Right, Enum.NormalId.Top)
    for _, e in { "MouseEnter", "MouseButton1Down", "MouseButton1Up" } do h[e]:Connect(function(f) print("h", e, f.Name) end) end
    h.MouseDrag:Connect(function(f, d) _G.hd = d print("drag", f.Name, math.round(d * 10) / 10) end)
    h.Parent = game.Players.LocalPlayer.PlayerGui
    local cam = workspace.CurrentCamera cam.CameraType = Enum.CameraType.Scriptable cam.CFrame = CFrame.lookAt(Vector3.new(0, 10, 4), Vector3.new(0, 8, -14))`, 3);
  await t.frames(3);
  const screenOf = key => t.eval(k => { const S = window.studio; for (const [h, e] of S.handleSet.items) { const m = e.meshes.find(x => x.key === k); if (m) return S.gui.view.project(m.at); } return null; }, key);
  const right = await screenOf('Right');
  check(right && right.x > (await t.eval(() => innerWidth)) / 2, `the Right handle is drawn right of the middle (${right && [Math.round(right.x), Math.round(right.y)]})`);
  if (t.shot) await t.golden('handles');
  await t.page.mouse.move(right.x, right.y); await t.sim(2);
  await t.page.mouse.down(); await t.sim(2);
  for (let i = 1; i <= 5; i++) { await t.page.mouse.move(right.x + 16 * i, right.y); await t.sim(1); }
  await t.page.mouse.up(); await t.sim(2);
  const hs = all('h'), drags = all('drag');
  check(hs.includes('MouseEnter Right') && hs.includes('MouseButton1Down Right') && hs.includes('MouseButton1Up Right'), `MouseEnter, MouseButton1Down and MouseButton1Up with Right (${hs})`);
  check(drags.length >= 3 && drags.every(d => d.startsWith('Right ')) && +drags[drags.length - 1].split(' ')[1] > 1, `MouseDrag(Right, distance): growing to more than a stud as the mouse moves right (${drags.join(' | ')})`);
  // ArcHandles: the Y ring, grabbed on its +X side and dragged round towards the camera.
  await luau(`workspace.Target:FindFirstChild("Move") local h = game.Players.LocalPlayer.PlayerGui.Move h.Visible = false
    local a = Instance.new("ArcHandles") a.Name = "Turn" a.Adornee = workspace.Target a.Axes = Axes.new(Enum.Axis.Y)
    a.MouseDrag:Connect(function(ax, ang, dr) print("arc", ax.Name, math.round(ang * 100) / 100) end)
    a.Parent = game.Players.LocalPlayer.PlayerGui`, 3);
  await t.frames(2);
  const ring = await t.eval(() => { const S = window.studio; for (const [h, e] of S.handleSet.items) { const m = e.meshes.find(x => x.key === 'Y'); if (m && e.root.isEnabled()) return S.gui.view.project([m.at[0] + m.R, m.at[1], m.at[2]]); } return null; });
  check(!!ring, 'the Y ring is drawn');
  if (ring) {
    await t.page.mouse.move(ring.x, ring.y); await t.sim(1); await t.page.mouse.down(); await t.sim(1);
    for (let i = 1; i <= 5; i++) { await t.page.mouse.move(ring.x - 6 * i, ring.y + 10 * i); await t.sim(1); }
    await t.page.mouse.up(); await t.sim(2);
  }
  const arcs = all('arc');
  check(arcs.length >= 2 && arcs.every(a => a.startsWith('Y ')) && arcs.some(a => Math.abs(+a.split(' ')[1]) > 0.05), `ArcHandles MouseDrag(Y, angle): the angle moves (${arcs.join(' | ')})`);
  check(!logs().some(l => /error|attempt/i.test(l)), `no script errors (${logs().filter(l => /error|attempt/i.test(l)).join(' | ')})`);
  done();
}
