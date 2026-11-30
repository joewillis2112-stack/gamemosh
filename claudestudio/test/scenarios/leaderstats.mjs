// The player list (places/leaderstats-lab.luau), against Roblox's CoreScripts:
// - columns: IsPrimary first, then Priority, then creation order (Wins, Coins, Stage);
// - numbers get thousands separators; 7+ characters abbreviate; no stat shows "-";
// - rows: highest first stat first, ties by name, players without it last;
// - the panel: top right, 4 px in, under the 58 px top bar, width
//   66 per stat + 16 + (150 + 11 per stat);
// - a script's change (the stage pad) shows; Tab and SetCoreGuiEnabled hide it;
// - on a phone, one stat column (run with --phone).
// Goldens: the list on desktop and on a phone.
export default async function (t) {
  const fail = [];
  const check = (ok, what) => { console.log((ok ? 'ok   ' : 'FAIL ') + what); if (!ok) fail.push(what); };
  await t.sim(30);
  await t.eval(() => window.studio.gui.fontsReady());
  await t.sim(1);
  const phone = await t.eval(() => window.studio.controls.isTouch);
  const state = () => t.eval(() => window.studio.gui.playerList.state);
  const rect = () => t.eval(() => { const r = window.studio.gui.playerList.el.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height, right: innerWidth - r.right }; });
  const me = await t.eval(() => window.studio.players.player.props.Name);
  let s = await state();
  console.log('list', JSON.stringify(s), JSON.stringify(await rect()));
  if (!phone) {
    check(JSON.stringify(s.columns) === '["Wins","Coins","Stage"]', 'columns: IsPrimary first, then Priority, then creation order');
    check(JSON.stringify(s.rows) === JSON.stringify([[me, '3', '1,250', '1']]), 'values with thousands separators');
    const r = await rect();
    check(s.width === 3 * 72 + 12 + 140 + 30 && Math.abs(r.w - s.width) < 0.5 && Math.abs(r.right - 12) < 0.5 && Math.abs(r.y - 12) < 0.5, `card at the top right, 12 px in, ${s.width} px wide`);
    check(Math.abs(r.h - (30 + 1 + 36)) < 0.5, 'one 36 px row under a 30 px header (and its hairline)');
  } else {
    check(JSON.stringify(s.columns) === '["Wins"]', 'a phone shows one stat column (the first)');
    check(s.width === 72 + 12 + 150, `phone card width ${s.width}`);
  }

  // The stage pad: the server script raises Stage once per visit.
  await t.eval(() => { const S = window.studio, p = S.player, V = p.holder.position.constructor; p.teleport(new V(0, 0, -16), 0); S.sim(20); });
  const stage = await t.eval(() => window.studio.players.player.children.find(c => c.props.Name === 'leaderstats').children.find(c => c.props.Name === 'Stage').props.Value);
  s = await state();
  check(stage === 2 && (phone || s.rows[0][3] === '2'), `the pad raised Stage to ${stage}, and the list shows it`);

  // Other players (made here: scripts can't create Players), to test the row order.
  await t.eval(() => {
    const S = window.studio, dm = S.dm, I = S.players.player.constructor, svc = S.players.service;
    const add = (name, stats) => {
      const p = new I(dm, 'Player'); p.props.Name = name; p.props.DisplayName = name; p.props.UserId = name.length * 1000;
      if (stats) {
        const f = new I(dm, 'Folder'); f.props.Name = 'leaderstats';
        for (const [k, v] of Object.entries(stats)) { const iv = new I(dm, 'IntValue'); iv.props.Name = k; iv.props.Value = v; dm.setParent(iv, f); }
        dm.setParent(f, p);
      }
      dm.setParent(p, svc);
    };
    add('alice', { Wins: 10, Coins: 1234567, Stage: 4 });
    add('Zed', { Wins: 3, Coins: 999999, Stage: 9 });
    add('Bob', null);
  });
  await t.sim(1);
  s = await state();
  const order = s.rows.map(r => r[0]);
  console.log('rows', JSON.stringify(s.rows));
  const want = me.toUpperCase() < 'ZED' ? ['alice', me, 'Zed', 'Bob'] : ['alice', 'Zed', me, 'Bob'];
  check(JSON.stringify(order) === JSON.stringify(want), `rows by Wins, highest first; a tie by name; no stats last (${order.join(', ')})`);
  if (!phone) {
    const row = n => s.rows.find(r => r[0] === n);
    check(row('alice')[2] === '1.23M' && row('Zed')[2] === '999,999' && row('Bob').slice(1).join() === '-,-,-', 'a 7-digit number abbreviates, 6 digits don\'t, a missing stat is "-"');
  }
  await t.frames(2);
  await t.shot('leaderstats'); await t.golden('leaderstats', { text: true });

  // Hiding: Tab on a keyboard, and StarterGui:SetCoreGuiEnabled from a script.
  const shown = () => t.eval(() => window.studio.gui.playerList.el.style.display !== 'none');
  if (!phone) {
    await t.page.keyboard.press('Tab'); await t.sim(1);
    const a = await shown();
    await t.page.keyboard.press('Tab'); await t.sim(1);
    check(!a && await shown(), 'Tab hides the list and shows it again');
  }
  await t.eval(() => window.studio.vm.run('core', `local SG = game:GetService("StarterGui") SG:SetCoreGuiEnabled(Enum.CoreGuiType.PlayerList, false) print("core", SG:GetCoreGuiEnabled(Enum.CoreGuiType.PlayerList), SG:GetCoreGuiEnabled(Enum.CoreGuiType.All))`));
  await t.sim(1);
  const hidden = !(await shown());
  await t.eval(() => window.studio.vm.run('core2', `game:GetService("StarterGui"):SetCoreGuiEnabled("All", true)`));
  await t.sim(1);
  const logs = t.logs.filter(l => l.includes('[luau]')).map(l => l.replace(/^\w+ \[luau\] /, ''));
  check(hidden && await shown() && logs.includes('core false false'), 'SetCoreGuiEnabled(PlayerList, false) hides it; All turns it back on');
  check(logs.includes('leaderstats made') && logs.filter(l => l.startsWith('stage ')).length === 1, 'the server script ran once per player join, and the pad fired once');
  // Teams: a 24 px row per team in its TeamColor, its players' stats summed, its players under it; Neutral only when
  // someone is on no team.
  await t.eval(() => window.studio.vm.run('teams', `local T = game:GetService("Teams")
    local r = Instance.new("Team") r.Name = "Red" r.TeamColor = BrickColor.new("Bright red") r.AutoAssignable = false r.Parent = T
    local b = Instance.new("Team") b.Name = "Blue" b.TeamColor = BrickColor.new("Bright blue") b.AutoAssignable = false b.Parent = T
    game.Players.LocalPlayer.Team = r`));
  await t.sim(2);
  s = await state();
  const teamRow = await t.eval(() => { const e = window.studio.gui.playerList.el.querySelector('[data-pl="team"]'); return e ? [e.getBoundingClientRect().height, getComputedStyle(e).backgroundColor, e.dataset.color] : null; });
  const statsOf = n => (s.teams.find(x => x.name === n) || {}).stats;
  // (The lab's other players are on no team: they're under Neutral, last.)
  const others = s.rows.map(r => r[0]).filter(n => n !== me).sort().join(), neutralOf = st => ((st.teams.find(x => x.name === 'Neutral') || {}).players || []).slice().sort().join();
  check(JSON.stringify(s.teams.slice(0, 2).map(x => [x.name, x.players])) === JSON.stringify([['Red', [me]], ['Blue', []]]) && s.teams.length === 3 && s.teams[2].name === 'Neutral' && neutralOf(s) === others
    && JSON.stringify(statsOf('Red')) === JSON.stringify(s.rows.find(r => r[0] === me).slice(1)) && statsOf('Blue').every(v => v === '-'),
    `teams in the Teams service's order, the player under Red, its stats summed, Blue empty; the players on no team under Neutral, last (${JSON.stringify(s.teams)})`);
  check(teamRow && Math.abs(teamRow[0] - 28) < 0.5 && /rgba\(196, 40, 28, 0.18\)/.test(teamRow[1]) && teamRow[2] === '196,40,28', `a team row: 28 px, tinted with its TeamColor (Bright red) (${teamRow})`);
  if (t.shot && !phone) await t.shot('leaderstats-teams');
  await t.eval(() => window.studio.vm.run('teams2', `game.Players.LocalPlayer.Neutral = true`)); await t.sim(2);
  s = await state();
  check(JSON.stringify(s.teams.slice(0, 2).map(x => [x.name, x.players])) === JSON.stringify([['Red', []], ['Blue', []]]) && neutralOf(s) === [others, me].join(',').split(',').filter(Boolean).sort().join(), `Neutral: the player under the Neutral row (${JSON.stringify(s.teams)})`);
  if (fail.length) throw new Error(fail.length + ' check(s) failed');
}
