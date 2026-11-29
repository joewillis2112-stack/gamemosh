// ContextActionService (luau/lib_callbacks.h, runtime/input.js), driven by the browser's own input:
// desktop:
// - BindAction to H: its handler hears Begin and End; UserInputService hears H as gameProcessedEvent true (sunk); an
//   unbound key still reaches it unprocessed;
// - the stack: the most recently bound first, Pass hands on to the next, a sink stops there; a higher priority comes
//   first whatever the order; a handler that yields sinks;
// - UnbindAction while the key is held: the handler hears Cancel with KeyCode Unknown and UserInputType None; binding
//   a higher priority over a held key cancels the old handler;
// - Enum.PlayerActions.CharacterJump hears Space; a W sunk by an action doesn't walk the character, and walks it again
//   once unbound;
// - GetBoundActionInfo / GetAllBoundActionInfo; LocalToolEquipped / LocalToolUnequipped; UnbindAllActions.
// phone:
// - createTouchButton: an ImageButton in PlayerGui.ContextActionGui.ContextButtonFrame, GetButton returns it, SetTitle
//   titles it; tapping it is Begin then End with a Touch input; at most 7 buttons.
export default async function (t) {
  const fail = [];
  const check = (ok, what) => { console.log((ok ? 'ok   ' : 'FAIL ') + what); if (!ok) fail.push(what); };
  const run = src => t.eval(s => window.studio.vm.run('cas', s), src);
  const logs = tag => (t.logs.filter(l => l.includes(`[luau] ${tag} `)).pop() || '').replace(new RegExp(`^.*\\[luau\\] ${tag} ?`), '');
  const phone = await t.eval(() => window.studio.controls.isTouch);
  await t.sim(30);
  await run(`_G.ev = {}
    local CAS, UIS = game:GetService("ContextActionService"), game:GetService("UserInputService")
    _G.rec = function(tag, result) return function(name, state, io) table.insert(_G.ev, string.format("%s:%s:%s:%s:%s", tag, name, state.Name, io.KeyCode.Name, io.UserInputType.Name)) return result end end
    UIS.InputBegan:Connect(function(i, gp) if i.UserInputType == Enum.UserInputType.Keyboard then table.insert(_G.ev, "uis:" .. i.KeyCode.Name .. ":" .. tostring(gp)) end end)`);
  await t.sim(1);
  const ev = async () => { await run(`print("casev", table.concat(_G.ev, " ")); _G.ev = {}`); await t.sim(1); return logs('casev'); };
  const ask = async src => { await run(`print("casask", ${src})`); await t.sim(1); return logs('casask'); };
  const key = async (code, frames = 1, input = null) => { await t.page.keyboard.down(code); await t.sim(frames, input); await t.page.keyboard.up(code); await t.sim(1, input); }; // (input 'live': the keyboard moves the character; sim's default holds still)
  if (!phone) {
    await run(`game:GetService("ContextActionService"):BindAction("Honk", _G.rec("h"), false, Enum.KeyCode.H)`); await t.sim(1);
    await key('KeyH'); await key('KeyG');
    let k = await ev();
    check(/h:Honk:Begin:H:Keyboard/.test(k) && /h:Honk:End:H:Keyboard/.test(k) && /uis:H:true/.test(k) && /uis:G:false/.test(k), `bound H: Begin and End; UIS hears it processed; an unbound G unprocessed (${k})`);
    await run(`local CAS = game:GetService("ContextActionService")
      CAS:BindAction("Under", _G.rec("under"), false, Enum.KeyCode.K)
      CAS:BindAction("Over", _G.rec("over", Enum.ContextActionResult.Pass), false, Enum.KeyCode.K)
      CAS:BindActionAtPriority("High", _G.rec("high"), false, 3000, Enum.KeyCode.J)
      CAS:BindActionAtPriority("Low", _G.rec("low"), false, 1000, Enum.KeyCode.J)
      CAS:BindAction("Slow", function() task.wait(0.1) table.insert(_G.ev, "slow:done") end, false, Enum.KeyCode.L)`); await t.sim(1);
    await key('KeyK'); await key('KeyJ'); await key('KeyL', 12);
    k = await ev();
    const order = k.split(' ').filter(x => /^(over|under|high|low):\w+:Begin/.test(x)).map(x => x.split(':')[0]).join(',');
    check(order === 'over,under,high', `the newest first, Pass hands on, a sink stops; priority 3000 before 1000 though bound first (${order})`);
    check(/uis:K:true/.test(k) && /uis:L:true/.test(k) && /slow:done/.test(k), `a handler that yields sinks (and finishes) (${k})`);
    // Cancel: unbound while held; a higher priority bound over a held key.
    await t.page.keyboard.down('KeyH'); await t.sim(1);
    await run(`game:GetService("ContextActionService"):UnbindAction("Honk")`); await t.sim(1);
    await t.page.keyboard.up('KeyH'); await t.sim(1);
    await t.page.keyboard.down('KeyJ'); await t.sim(1);
    await run(`game:GetService("ContextActionService"):BindActionAtPriority("Higher", _G.rec("higher"), false, 4000, Enum.KeyCode.J)`); await t.sim(1);
    await t.page.keyboard.up('KeyJ'); await t.sim(1);
    k = await ev();
    check(/h:Honk:Cancel:Unknown:None/.test(k) && !/h:Honk:End/.test(k) && /uis:H:true/.test(k), `unbound while held: Cancel with KeyCode Unknown, UserInputType None; no End (${k})`);
    check(/high:High:Cancel:Unknown:None/.test(k), `a higher priority bound over a held J cancels the old handler (${k})`);
    // PlayerActions; W sunk doesn't walk.
    await run(`local CAS = game:GetService("ContextActionService") CAS:BindAction("Jumpy", _G.rec("jump"), false, Enum.PlayerActions.CharacterJump) CAS:BindAction("NoWalk", _G.rec("nowalk"), false, Enum.KeyCode.W)`); await t.sim(1);
    await key('Space');
    const at = () => t.eval(() => { const r = window.studio.dm.services.Players.props.LocalPlayer.props.Character.props.PrimaryPart.props.CFrame; return [r.x, r.z]; });
    const p0 = await at(); await key('KeyW', 30, 'live'); const p1 = await at();
    await run(`game:GetService("ContextActionService"):UnbindAction("NoWalk")`); await t.sim(1);
    await key('KeyW', 30, 'live'); const p2 = await at();
    k = await ev();
    check(/jump:Jumpy:Begin:Space/.test(k), `PlayerActions.CharacterJump hears Space (${k})`);
    check(Math.hypot(p1[0] - p0[0], p1[1] - p0[1]) < 0.2 && Math.hypot(p2[0] - p1[0], p2[1] - p1[1]) > 2, `W sunk by an action doesn't walk the character; unbound, it does (${(Math.hypot(p1[0] - p0[0], p1[1] - p0[1])).toFixed(2)}, ${(Math.hypot(p2[0] - p1[0], p2[1] - p1[1])).toFixed(2)})`);
    // Info.
    const info = await ask(`(function() local CAS = game:GetService("ContextActionService") CAS:SetTitle("Under", "Hi") CAS:SetDescription("Under", "desc")
      local i, all, n = CAS:GetBoundActionInfo("Under"), CAS:GetAllBoundActionInfo(), 0 for _ in pairs(all) do n += 1 end
      return string.format("%d %s %d %s %s %s %d %s", i.priorityLevel, tostring(i.createTouchButton), #i.inputTypes, tostring(i.title), tostring(i.description), tostring(i.image), n, tostring(next(CAS:GetBoundActionInfo("Nope")))) end)()`);
    check(info === '2000 false 1 Hi desc nil 7 nil', `GetBoundActionInfo: priority 2000, no button, 1 input, title / description set, image nil; 7 bound; an unknown name: empty (${info})`);
    // Tools.
    await run(`local CAS = game:GetService("ContextActionService")
      CAS.LocalToolEquipped:Connect(function(t) table.insert(_G.ev, "equip:" .. t.Name) end) CAS.LocalToolUnequipped:Connect(function(t) table.insert(_G.ev, "unequip:" .. t.Name) end)
      local tool = Instance.new("Tool") tool.Name = "Wand" tool.RequiresHandle = false tool.Parent = game.Players.LocalPlayer.Backpack`); await t.sim(1);
    await run(`game.Players.LocalPlayer.Character.Humanoid:EquipTool(game.Players.LocalPlayer.Backpack.Wand)`); await t.sim(2);
    const icon = await ask(`tostring(game:GetService("ContextActionService"):GetCurrentLocalToolIcon())`);
    await run(`game.Players.LocalPlayer.Character.Humanoid:UnequipTools()`); await t.sim(2);
    await run(`game:GetService("ContextActionService"):UnbindAllActions()`); await t.sim(1);
    const left = await ask(`next(game:GetService("ContextActionService"):GetAllBoundActionInfo()) == nil`);
    await key('KeyK');
    k = await ev();
    check(/equip:Wand/.test(k) && /unequip:Wand/.test(k) && icon === '', `LocalToolEquipped / LocalToolUnequipped; GetCurrentLocalToolIcon its TextureId "" (${k}; "${icon}")`);
    check(left === 'true' && /uis:K:false/.test(k) && !/under:/.test(k), `UnbindAllActions: nothing bound, K reaches UIS unprocessed (${left}, ${k})`);
  } else {
    const cdp = await t.page.context().newCDPSession(t.page);
    await run(`local CAS = game:GetService("ContextActionService")
      CAS:BindAction("Fire", _G.rec("fire"), true, Enum.KeyCode.F) CAS:SetTitle("Fire", "Fire")
      for i = 1, 7 do CAS:BindAction("Extra" .. i, _G.rec("x"), true, Enum.KeyCode.Q) end`); await t.sim(3);
    const btn = await ask(`(function() local CAS = game:GetService("ContextActionService") local b = CAS:GetButton("Fire") local f = game.Players.LocalPlayer.PlayerGui.ContextActionGui.ContextButtonFrame
      local n = 0 for _, c in ipairs(f:GetChildren()) do if c:IsA("ImageButton") then n += 1 end end
      return string.format("%s %s %d %s %d %d", tostring(b and b.Parent == f), b and b.ActionTitle.Text, n, tostring(CAS:GetButton("Extra7")), b.AbsolutePosition.X + b.AbsoluteSize.X / 2, b.AbsolutePosition.Y + b.AbsoluteSize.Y / 2) end)()`);
    const [inFrame, title, count, seventh, bx, by] = btn.split(' ');
    check(inFrame === 'true' && title === 'Fire' && +count === 7 && seventh === 'nil', `a touch button in ContextActionGui.ContextButtonFrame, titled by SetTitle; at most 7 (${btn})`);
    const inset = 58; // (AbsolutePosition is under the top bar)
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: +bx, y: +by + inset, id: 1 }] }); await t.sim(2);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await t.sim(2);
    const k = await ev();
    check(/fire:Fire:Begin:\w+:Touch/.test(k) && /fire:Fire:End:\w+:Touch/.test(k), `tapping it: Begin then End with a Touch input (${k})`);
  }
  if (fail.length) throw new Error(fail.length + ' failed');
}
