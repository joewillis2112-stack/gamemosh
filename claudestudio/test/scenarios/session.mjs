// A player's session in the page (runtime/players.js, runtime/disconnect.js, web/play.js; mashup-research/ROBLOX_PLATFORM_SERVICES_2026-12-01.md):
// - spawning: CharacterAppearanceLoaded fires after CharacterAdded; HasAppearanceLoaded; CharacterAppearanceId is the UserId;
// - Player.Idled: two minutes after the last input, then every 30 seconds; input resets it;
// - the page going away (dm.close): BindToClose's functions run with the reason;
// - Player:Kick on the local player: a notice in Claude Studio's own look (a golden), and the game stops.
export default async function (t) {
  const fail = [];
  const check = (ok, what) => { console.log((ok ? 'ok   ' : 'FAIL ') + what); if (!ok) fail.push(what); };
  const run = async src => { await t.eval(s => window.studio.vm.run('se', s), src); await t.sim(3); };
  const said = tag => t.logs.filter(l => l.includes(`[luau] ${tag}`)).map(l => l.replace(new RegExp(`^.*\\[luau\\] ${tag} ?`), ''));
  await t.sim(30);
  await run(`local me = game.Players.LocalPlayer
    me.CharacterAdded:Connect(function() print("ev added") end)
    me.CharacterAppearanceLoaded:Connect(function(c) print("ev appearance", c == me.Character) end)
    me.Idled:Connect(function(s) print("idled", math.floor(s)) end)
    game:BindToClose(function(reason) print("closed", reason) end)
    print("app", me:HasAppearanceLoaded(), me.CharacterAppearanceId == me.UserId)
    me:LoadCharacter()`);
  await t.sim(30);
  const order = t.logs.filter(l => /\[luau\] ev /.test(l)).map(l => l.replace(/^.*\[luau\] ev /, ''));
  check(said('app')[0] === 'true true', `after spawning, HasAppearanceLoaded; CharacterAppearanceId is the UserId (${said('app')[0]})`);
  check(order.join('|') === 'added|appearance true', `LoadCharacter: CharacterAdded, then CharacterAppearanceLoaded with the character (${order.join('|')})`);
  // Idled.
  await t.eval(() => { const d = window.studio.dm; d.lastActive = d.clock - 125; }); await t.sim(3);
  const first = said('idled');
  await t.eval(() => { const d = window.studio.dm; d.lastActive = d.clock - 155; }); await t.sim(3);
  const second = said('idled');
  await t.page.mouse.move(200, 200); await t.page.mouse.move(220, 210); await t.sim(3);
  const afterInput = said('idled').length;
  check(first.length === 1 && +first[0] >= 125 && second.length === 2 && +second[1] >= 155 && afterInput === 2, `Idled after two minutes, again 30 s later; input stops it (${JSON.stringify(said('idled'))}, ${afterInput})`);
  // The page going away.
  await t.eval(() => { window.studio.dm.close('Unknown'); window.studio.vm.flush(); }); await t.sim(2);
  check(said('closed')[0] === 'Enum.CloseReason.Unknown', `closing runs BindToClose's function with the reason (${said('closed')})`);
  // Kick: the notice, and the game stops.
  await run(`game.Players.LocalPlayer:Kick("Thanks for playing! The round is over.")`);
  await t.frames(2);
  const k = await t.eval(() => window.studio.disconnect.state());
  const c0 = await t.eval(() => window.studio.dm.clock); await t.sim(20); const c1 = await t.eval(() => window.studio.dm.clock);
  check(k && k.shown && k.message === 'Thanks for playing! The round is over.' && c0 === c1, `Kick: the notice with the message; the game's clock stops (${JSON.stringify(k)}; ${c0} -> ${c1})`);
  if (t.shot) await t.golden('kicked');
  if (fail.length) throw new Error(fail.length + ' failed');
}
