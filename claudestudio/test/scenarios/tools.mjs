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
  if (fail.length) throw new Error(fail.length + ' failed');
}
