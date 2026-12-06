// NPC Dialogs (runtime/dialogs.js; web/datamodel.js Dialog; classes/Dialog.yaml), with real clicks or taps: a badge over
// the NPC's part while the character is near (Purpose's sign, Tone's ring); a click starts the talk (InUse,
// GetCurrentPlayers) with InitialPrompt and the choices; a choice fires DialogChoiceSelected(player, choice), shows its
// ResponseDialog and its own choices; the goodbye ends it; far away, no badge; a golden of the card.
export default async function (t) {
  const fail = [];
  const check = (ok, what) => { console.log((ok ? 'ok   ' : 'FAIL ') + what); if (!ok) fail.push(what); };
  const run = async (src, n = 3) => { await t.eval(s => window.studio.vm.run('dlg', s), src); await t.sim(n); };
  const said = tag => t.logs.filter(l => l.includes(`[luau] ${tag} `)).map(l => l.replace(new RegExp(`^.*\\[luau\\] ${tag} `), ''));
  const phone = await t.eval(() => matchMedia('(max-width:760px)').matches || window.studio.controls.isTouch);
  const tap = async sel => { const r = await t.eval(s => { const el = document.querySelector(s); const b = el && el.getBoundingClientRect(); return b && b.width ? { x: b.left + b.width / 2, y: b.top + b.height / 2 } : null; }, sel); if (!r) return false; if (phone) await t.page.touchscreen.tap(r.x, r.y); else await t.page.mouse.click(r.x, r.y); await t.sim(2); return true; };
  await t.sim(40);
  await run(`local root = game.Players.LocalPlayer.Character.HumanoidRootPart
    local npc = Instance.new("Part") npc.Name = "Keeper" npc.Anchored = true npc.Size = Vector3.new(2, 2, 2)
    npc.CFrame = root.CFrame * CFrame.new(0, 1, -10) npc.Color = Color3.fromRGB(200, 170, 120) npc.Parent = workspace
    local d = Instance.new("Dialog") d.InitialPrompt = "Welcome to the shop. Need anything?" d.Purpose = Enum.DialogPurpose.Shop d.Tone = Enum.DialogTone.Friendly
    d.TriggerOffset = Vector3.new(0, 3, 0) d.GoodbyeDialog = "Just looking" d.Parent = npc
    local a = Instance.new("DialogChoice") a.Name = "Buy" a.UserDialog = "What do you sell?" a.ResponseDialog = "Swords and shields." a.Parent = d
    local a2 = Instance.new("DialogChoice") a2.Name = "Sword" a2.UserDialog = "A sword, please." a2.ResponseDialog = "Here you go!" a2.GoodbyeChoiceActive = false a2.Parent = a
    local b = Instance.new("DialogChoice") b.Name = "Who" b.UserDialog = "Who are you?" b.ResponseDialog = "The keeper." b.Parent = d
    d.DialogChoiceSelected:Connect(function(p, c) print("picked", p.Name, c.Name, d.InUse, #d:GetCurrentPlayers()) end)`, 5);
  await t.frames(2);
  const st = () => t.eval(() => { const b = document.querySelector('[data-dialog-badge]'), c = document.querySelector('[data-dialog-card]'); return { badge: !!b && b.style.display !== 'none', sign: b && b.textContent, card: !!c && c.style.display !== 'none', line: c && c.querySelector('[data-d=line]').textContent, choices: c ? [...c.querySelectorAll('[data-choice]')].map(x => x.textContent) : [] }; });
  let s = await st();
  check(s.badge && s.sign === '$' && !s.card, `near the NPC: its badge with the Shop sign, no card yet (${JSON.stringify(s)})`);
  await tap('[data-dialog-badge]');
  s = await st();
  const inUse = await t.eval(() => window.studio.dm.workspace.children.find(c => c.props.Name === 'Keeper').children[0].props.InUse);
  check(s.card && !s.badge && s.line === 'Welcome to the shop. Need anything?' && s.choices.join('|') === 'What do you sell?|Who are you?|Just looking' && inUse, `a click starts it: InitialPrompt, the choices, the goodbye; InUse (${JSON.stringify(s)})`);
  if (t.shot) await t.golden('dialog');
  await tap('[data-choice="What do you sell?"]'); await t.sim(2);
  s = await st();
  const me = await t.eval(() => window.studio.dm.service('Players').props.LocalPlayer.props.Name);
  check(said('picked')[0] === `${me} Buy true 1` && s.line === 'Swords and shields.' && s.choices.join('|') === 'A sword, please.|Goodbye', `a choice: DialogChoiceSelected(player, choice); its response and its own choices (${said('picked')}; ${JSON.stringify(s)})`);
  await tap('[data-choice="A sword, please."]'); await t.sim(2);
  s = await st();
  check(s.line === 'Here you go!' && !s.choices.length, `nothing left to choose: the response alone (${JSON.stringify(s)})`);
  await t.sim(60 * 4 + 10);
  s = await st();
  const inUse2 = await t.eval(() => window.studio.dm.workspace.children.find(c => c.props.Name === 'Keeper').children[0].props.InUse);
  check(!s.card && s.badge && !inUse2, `a moment later it closes; InUse false; the badge is back (${JSON.stringify(s)})`);
  await tap('[data-dialog-badge]'); await tap('[data-choice="goodbye"]');
  s = await st();
  check(!s.card && s.badge, `the goodbye ends it (${JSON.stringify(s)})`);
  await run(`game.Players.LocalPlayer.Character:PivotTo(game.Players.LocalPlayer.Character:GetPivot() * CFrame.new(0, 0, 60))`, 5);
  s = await st();
  check(!s.badge, `far away: no badge (${JSON.stringify(s)})`);
  if (fail.length) throw new Error(fail.length + ' failed');
}
