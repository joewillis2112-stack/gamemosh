// Tools (run with --place places/tools-lab.luau; runtime/tools.js, mashup-research/ROBLOX_TOOLS_2026-11-28.md):
// - StarterPack's tools are in the Backpack, in its order;
// - Humanoid:EquipTool holds one in the right hand: in the character, Equipped fired, a RightGrip Weld (hand to Handle,
//   C1 the Grip), the Handle where the weld puts it and kept there while walking, its welded Guard with it; no body;
// - a click on the view fires Activated, its release Deactivated; not with Ctrl, not with Enabled false; with
//   ManualActivationOnly only Tool:Activate() does;
// - walking into the lying Lantern picks it up, equipped (the Sword back in the Backpack, Unequipped fired);
// - Backspace drops it where it is and it falls, not picked up again while still touching; CanBeDropped false keeps it;
// - UnequipTools puts it in the Backpack; a tool needing a Handle without one fires no Equipped; one that doesn't, does.
export default async function (t) {
  const fail = [];
  const check = (ok, what) => { console.log((ok ? 'ok   ' : 'FAIL ') + what); if (!ok) fail.push(what); };
  const run = src => t.eval(s => window.studio.vm.run('tools', s), src);
  const logs = tag => t.logs.filter(l => l.includes(`[luau] ${tag}`)).pop() || '';
  const near = (a, b, tol) => Math.abs(a - b) <= tol;
  const click = (down, ctrl = false) => t.eval(([d, c]) => { const cv = document.querySelector('canvas'); (d ? cv : window).dispatchEvent(new PointerEvent(d ? 'pointerdown' : 'pointerup', { pointerType: 'mouse', button: 0, ctrlKey: c, bubbles: true })); }, [down, ctrl]);
  const key = code => t.eval(c => { window.dispatchEvent(new KeyboardEvent('keydown', { code: c, bubbles: true })); window.dispatchEvent(new KeyboardEvent('keyup', { code: c, bubbles: true })); }, code);
  await t.sim(30);
  await run(`_G.ev = {}
    local lp = game.Players.LocalPlayer
    local names = {}; for _, c in ipairs(lp.Backpack:GetChildren()) do table.insert(names, c.Name) end
    print("pack", table.concat(names, " "))
    for _, n in ipairs({"Sword", "Wand", "Spell"}) do local tl = lp.Backpack[n]
      for _, e in ipairs({"Equipped", "Unequipped", "Activated", "Deactivated"}) do tl[e]:Connect(function() table.insert(_G.ev, n .. "." .. e) end) end end
    workspace.Lantern.Equipped:Connect(function() table.insert(_G.ev, "Lantern.Equipped") end)
    workspace.Lantern.Unequipped:Connect(function() table.insert(_G.ev, "Lantern.Unequipped") end)`);
  await t.sim(1);
  check(logs('pack').endsWith('pack Sword Wand Spell'), `StarterPack's tools in the Backpack, in order: ${logs('pack').replace(/^.*pack /, '')}`);
  const ev = async () => { await run(`print("ev", table.concat(_G.ev, ",")); _G.ev = {}`); await t.sim(1); return logs('ev').replace(/^.*\] ev ?/, ''); };

  // The hotbar (runtime/backpackgui.js): a slot per tool in order, numbered on a keyboard; a number key or a click
  // equips, again puts away; its ToolTip on hover; three slots at most on a phone.
  const bar = () => t.eval(() => { const el = document.querySelector('.cs-hotbar'); if (!el || el.style.display === 'none') return null;
    return [...el.querySelectorAll('[data-slot]')].map(s => ({ i: +s.dataset.slot, text: s.innerText.trim().replace(/\s+/g, ' '), name: s.querySelector('[data-name]')?.innerText, num: s.querySelector('[data-num]')?.innerText || '', x: s.getBoundingClientRect().x, eq: [...s.querySelectorAll('div')].some(d => d.style.background === 'rgb(90, 142, 233)') })); });
  const phone = await t.eval(() => window.studio.controls.isTouch);
  const hb = await bar();
  check(hb && hb.length === 3 && hb.map(x => x.name).join(',') === 'Sword,Wand,Spell' && hb.map(x => x.num).join('') === (phone ? '' : '123') && hb[1].x - hb[0].x === 65, `hotbar: ${hb && hb.map(x => (x.num ? x.num + ' ' : '') + x.name).join(' | ')}, 65 px apart, ${phone ? 'no numbers on a phone' : 'numbered'}`);
  await key('Digit1'); await t.sim(2);
  const b1 = await bar(), in1 = await t.eval(() => window.studio.players.model.children.some(c => c.props.Name === 'Sword'));
  await key('Digit1'); await t.sim(2);
  const in2 = await t.eval(() => window.studio.players.model.children.some(c => c.props.Name === 'Sword'));
  check(in1 && b1[0].eq && !b1[1].eq && !in2, `key 1 equips the Sword (its slot edged blue), 1 again puts it away`);
  await t.eval(() => document.querySelector('.cs-hotbar [data-slot="2"]').click()); await t.sim(2);
  const in3 = await t.eval(() => window.studio.players.model.children.find(c => c.ClassName === 'Tool')?.props.Name);
  await t.eval(() => document.querySelector('.cs-hotbar [data-slot="2"]').click()); await t.sim(2);
  check(in3 === 'Spell', `clicking slot 3 equips the Spell (${in3}), clicking again puts it away`);
  const tip = await t.eval(() => { const s = document.querySelector('.cs-hotbar [data-slot="0"]'); s.dispatchEvent(new PointerEvent('pointerover', { bubbles: true })); const tp = s.querySelector('[data-tip]'); return tp && getComputedStyle(tp).display !== 'none' ? tp.innerText : null; });
  check(tip === 'A sword', `hovering the Sword's slot shows its ToolTip (${tip})`);
  await run(`game.StarterGui:SetCoreGuiEnabled(Enum.CoreGuiType.Backpack, false)`); await t.sim(2);
  const off = await bar(); await key('Digit1'); await t.sim(2);
  const in4 = await t.eval(() => window.studio.players.model.children.some(c => c.ClassName === 'Tool'));
  await run(`game.StarterGui:SetCoreGuiEnabled(Enum.CoreGuiType.Backpack, true)`); await t.sim(2);
  check(off === null && !in4 && (await bar()).length === 3, 'SetCoreGuiEnabled(Backpack, false): no hotbar, its keys do nothing; true: back');
  await ev();
  // Equip the Sword.
  await run(`local ch = game.Players.LocalPlayer.Character; ch.Humanoid:EquipTool(game.Players.LocalPlayer.Backpack.Sword)`);
  await t.sim(2);
  await run(`local ch = game.Players.LocalPlayer.Character; local s = ch:FindFirstChild("Sword"); local hand = ch:FindFirstChild("RightHand") or ch:FindFirstChild("Right Arm")
    local g = hand:FindFirstChild("RightGrip"); local want = hand.CFrame * g.C0 * g.C1:Inverse()
    print("held", s ~= nil, g and g.ClassName, g and g.Part0 == hand, g and g.Part1 == s.Handle, g and g.C1 == s.Grip, string.format("%.4f", (s.Handle.Position - want.Position).Magnitude), string.format("%.3f", (s.Guard.Position - s.Handle.CFrame:PointToWorldSpace(Vector3.new(0, 0, -0.5))).Magnitude))`);
  await t.sim(1);
  const held = logs('held').replace(/^.*held /, '').split(' ');
  check(held[0] === 'true' && held[1] === 'Weld' && held[2] === 'true' && held[3] === 'true' && held[4] === 'true' && +held[5] < 1e-3 && +held[6] < 1e-3, `EquipTool: in the character, a RightGrip Weld from the hand to the Handle with C1 the Grip, the Handle where it puts it (${held[5]} off), the Guard with it (${held[6]})`);
  check(/Sword\.Equipped/.test(await ev()), 'Equipped fired');
  const b0 = await t.eval(() => { const S = window.studio, ch = S.players.model, s = ch.children.find(c => c.props.Name === 'Sword'), h = s.children.find(c => c.props.Name === 'Handle'), e = S.world.parts.get(h); return { body: !!(e && e.agg), drawn: !!(e && e.mesh && e.mesh.isEnabled()) }; });
  await t.sim(30, { move: [0, 1] });
  await run(`local ch = game.Players.LocalPlayer.Character; local s = ch.Sword; local hand = ch:FindFirstChild("RightHand") or ch:FindFirstChild("Right Arm"); local g = hand.RightGrip
    print("walked", string.format("%.4f", (s.Handle.Position - (hand.CFrame * g.C0 * g.C1:Inverse()).Position).Magnitude))`);
  await t.sim(1);
  check(!b0.body && b0.drawn && +logs('walked').replace(/^.*walked /, '') < 1e-3, `held, it's drawn with no physics body, and stays in the hand while walking (${logs('walked').replace(/^.*walked /, '')} off)`);

  // Activation.
  await click(true); await t.sim(1); await click(false); await t.sim(1);
  check(await ev() === 'Sword.Activated,Sword.Deactivated', 'a click on the view: Activated, then on release Deactivated');
  await click(true, true); await t.sim(1); await click(false, true); await t.sim(1);
  await run(`game.Players.LocalPlayer.Character.Sword.Enabled = false`); await click(true); await t.sim(1); await click(false); await t.sim(1);
  check(await ev() === '', 'not with Ctrl held, nor with Enabled false');
  await run(`local s = game.Players.LocalPlayer.Character.Sword; s.Enabled = true; s.ManualActivationOnly = true`); await click(true); await t.sim(1); await click(false); await t.sim(1);
  const manual0 = await ev();
  await run(`local s = game.Players.LocalPlayer.Character.Sword; s:Activate(); s:Deactivate(); s.ManualActivationOnly = false`); await t.sim(1);
  check(manual0 === '' && await ev() === 'Sword.Activated,Sword.Deactivated', 'ManualActivationOnly: a click does nothing, Tool:Activate() and Deactivate() fire them');

  // Pick up the Lantern (lying at z -6, in front of the spawn at z 12 ... the character walked 30 frames toward -Z).
  for (let i = 0; i < 40; i++) { const where = await t.eval(() => { const ch = window.studio.players.model; return ch.children.some(c => c.props.Name === 'Lantern'); }); if (where) break; await t.sim(5, { move: [0, 1] }); }
  await run(`local lp = game.Players.LocalPlayer; print("picked", lp.Character:FindFirstChild("Lantern") ~= nil, lp.Backpack:FindFirstChild("Sword") ~= nil)`); await t.sim(1);
  const pk = logs('picked').replace(/^.*picked /, '');
  check(pk === 'true true', `walking into the lying Lantern picks it up, held; the Sword back in the Backpack (${pk})`);
  const e1 = await ev();
  check(e1 === 'Sword.Unequipped,Lantern.Equipped', `Sword.Unequipped, then Lantern.Equipped (${e1})`);
  const b5 = await bar();
  check(phone ? b5.length === 3 && !b5.some(x => /Lantern/.test(x.text)) : b5.length === 4 && b5[3].name === 'Lantern' && b5[3].eq, `the Lantern ${phone ? 'gets no slot on a phone (three, all taken)' : 'takes the fourth slot, equipped'} (${b5.map(x => x.text).join(' | ')})`);

  // Drop it.
  const y0 = await t.eval(() => window.studio.players.model.children.find(c => c.props.Name === 'Lantern').children.find(c => c.props.Name === 'Handle').props.CFrame.y);
  await key('Backspace'); await t.sim(60);
  const dr = await t.eval(() => { const S = window.studio, l = S.dm.workspace.children.find(c => c.props.Name === 'Lantern'); const h = l && l.children.find(c => c.props.Name === 'Handle'); return { inWs: !!l, y: h ? h.props.CFrame.y : null, body: !!(h && S.world.parts.get(h) && S.world.parts.get(h).agg) }; });
  check(dr.inWs && dr.body && dr.y < y0 - 0.2 && near(dr.y, 0.75, 0.3), `Backspace drops it into the Workspace with a body again; it fell from ${y0.toFixed(2)} to ${dr.y && dr.y.toFixed(2)} and wasn't picked up again while still touching`);
  check(/Lantern\.Unequipped/.test(await ev()), 'Unequipped fired on the drop');
  await run(`local lp = game.Players.LocalPlayer; lp.Character.Humanoid:EquipTool(lp.Backpack.Sword); lp.Character.Sword.CanBeDropped = false`); await t.sim(2);
  await key('Backspace'); await t.sim(2);
  await run(`local lp = game.Players.LocalPlayer; print("kept", lp.Character:FindFirstChild("Sword") ~= nil); lp.Character.Humanoid:UnequipTools(); print("unequipped", lp.Backpack:FindFirstChild("Sword") ~= nil, lp.Character:FindFirstChild("Sword") == nil)`); await t.sim(2);
  check(logs('kept').endsWith('true') && logs('unequipped').endsWith('true true'), `CanBeDropped false: Backspace keeps it; UnequipTools puts it in the Backpack`);
  await ev();
  // Handles.
  await run(`local lp = game.Players.LocalPlayer; lp.Character.Humanoid:EquipTool(lp.Backpack.Wand)`); await t.sim(2);
  const wand = await ev();
  await run(`local lp = game.Players.LocalPlayer; lp.Character.Humanoid:EquipTool(lp.Backpack.Spell)`); await t.sim(2);
  await click(true); await t.sim(1); await click(false); await t.sim(1);
  const spell = await ev();
  check(wand === '' && /Spell\.Equipped/.test(spell) && /Spell\.Activated/.test(spell), `RequiresHandle without a Handle: no Equipped (${wand || 'none'}); RequiresHandle false: Equipped and Activated (${spell})`);
  // The Mouse: Equipped passes the player's (GetMouse's); from a camera looking straight down at the floor, under the
  // pointer in the middle: Target the Baseplate, Hit on its top, TargetSurface Top; with the Baseplate as TargetFilter,
  // nothing: Hit 1000 studs out, Target nil, TargetSurface Right; Move and Button1Down fire.
  await run(`_G.mev = {}; local lp = game.Players.LocalPlayer; lp.Character.Humanoid:UnequipTools()
    local s = lp.Backpack.Sword; s.Equipped:Connect(function(m) _G.eqm = m end)
    lp.Character.Humanoid:EquipTool(s)`); await t.sim(2);
  await run(`local m = game.Players.LocalPlayer:GetMouse(); print("mouse", typeof(_G.eqm), _G.eqm and _G.eqm.ClassName, _G.eqm == m)
    m.Move:Connect(function() _G.mev.move = true end); m.Button1Down:Connect(function() _G.mev.down = true end)
    local c = workspace.CurrentCamera; c.CameraType = Enum.CameraType.Scriptable; c.CFrame = CFrame.new(20, 50, 20) * CFrame.Angles(-math.pi / 2, 0, 0)`);
  await t.sim(2); await t.frames(1);
  await t.eval(() => { const cv = document.querySelector('canvas'); cv.dispatchEvent(new PointerEvent('pointermove', { pointerType: 'mouse', clientX: innerWidth / 2, clientY: innerHeight / 2, bubbles: true })); });
  await run(`local m = game.Players.LocalPlayer:GetMouse(); local f = function(v) return string.format("%.2f %.2f %.2f", v.X, v.Y, v.Z) end
    print("mhit", m.Target and m.Target.Name, f(m.Hit.Position), m.TargetSurface.Name, f(m.Hit.LookVector), f(m.Origin.Position))
    m.TargetFilter = workspace.Baseplate
    print("mfilt", m.Target, string.format("%.1f", (m.Hit.Position - workspace.CurrentCamera.CFrame.Position).Magnitude), m.TargetSurface.Name); m.TargetFilter = nil`);
  await t.sim(1);
  await click(true); await t.sim(1); await click(false); await t.sim(1);
  await run(`print("mev", _G.mev.move, _G.mev.down)`); await t.sim(1);
  check(logs('mouse').endsWith('Instance PlayerMouse true'), `Equipped passes the player's Mouse (${logs('mouse').replace(/^.*mouse /, '')})`);
  const mh = logs('mhit').replace(/^.*mhit /, '');
  check(/^Baseplate 20\.00 -?0\.00 20\.00 Top -?0\.00 -1\.00 -?0\.00 20\.00 50\.00 20\.00$/.test(mh), `under the pointer: Target, Hit, TargetSurface, Hit's look, Origin (${mh})`);
  check(logs('mfilt').endsWith('nil 1000.0 Right'), `TargetFilter the Baseplate: nothing hit, Hit 1000 studs out, Right (${logs('mfilt').replace(/^.*mfilt /, '')})`);
  check(logs('mev').endsWith('true true'), 'Mouse.Move and Button1Down fire');
  await run(`workspace.CurrentCamera.CameraType = Enum.CameraType.Custom`);
  // The hold pose: the right arm points forward (its UpVector the character's back); a toolanim Slash is read and
  // removed, the arm swings down, then back up after 0.3 s.
  const arm = async () => { await run(`local ch = game.Players.LocalPlayer.Character; local a = (ch:FindFirstChild("RightUpperArm") or ch["Right Arm"]).CFrame.UpVector; print("arm", string.format("%.2f %.2f", a:Dot(ch.HumanoidRootPart.CFrame.LookVector), a.Y), ch.Sword:FindFirstChild("toolanim") ~= nil)`); await t.sim(1); return logs('arm').replace(/^.*arm /, '').split(' '); };
  await t.sim(30); const ah = await arm();
  await run(`local v = Instance.new("StringValue"); v.Name = "toolanim"; v.Value = "Slash"; v.Parent = game.Players.LocalPlayer.Character.Sword`); await t.sim(8);
  const as = await arm(); await t.sim(40); const ab = await arm();
  check(+ah[0] < -0.95 && +as[1] > 0.95 && as[2] === 'false' && +ab[0] < -0.95, `holding: the arm forward (${ah[0]}); a toolanim Slash swings it down (up ${as[1]}, the value taken: ${as[2] === 'false'}), then back (${ab[0]})`);
  // An R15 NPC given a Sword holds it the same way: a RightGrip in its RightHand, the Handle placed by it, its arm
  // forward; Equipped passes nil (no player's Mouse).
  await run(`local s = game.StarterPack.Sword:Clone(); s.Equipped:Connect(function(m) _G.npcMouse = tostring(m) end); s.Parent = workspace.Guard`); await t.sim(40);
  await run(`local g = workspace.Guard; local h = g.RightHand; local w = h:FindFirstChild("RightGrip"); local want = w and (h.CFrame * w.C0 * w.C1:Inverse())
    local a = g.RightUpperArm.CFrame.UpVector
    print("npc", w ~= nil, w and string.format("%.4f", (g.Sword.Handle.Position - want.Position).Magnitude), string.format("%.2f", a:Dot(g.HumanoidRootPart.CFrame.LookVector)), _G.npcMouse)`); await t.sim(1);
  const np = logs('npc').replace(/^.*npc /, '').split(' ');
  check(np[0] === 'true' && +np[1] < 1e-3 && +np[2] < -0.95 && np[3] === 'nil', `an R15 NPC holds a Sword: a RightGrip in its RightHand, the Handle where it puts it (${np[1]}), its arm forward (${np[2]}), Equipped's mouse ${np[3]}`);
  if (t.golden) { await run(`local c = workspace.CurrentCamera; c.CameraType = Enum.CameraType.Scriptable; local r = game.Players.LocalPlayer.Character.HumanoidRootPart.Position; c.CFrame = CFrame.lookAt(r + Vector3.new(7, 2, -5), r + Vector3.new(0, 1, 0))`); await t.sim(1); await t.frames(3); await t.golden('tools-held', { text: true }); }
  if (fail.length) throw new Error(fail.length + ' failed');
}
