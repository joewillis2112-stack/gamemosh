// UITableLayout (runtime/gui.js tableLayout; classes/UITableLayout.yaml), a 3 x 2 table in a 300 x 120 Frame:
// - FillEmptySpaceColumns and Rows: each cell the box shared out (100 x 60), padding between;
// - the rows placed one under another, the cells side by side in each, in LayoutOrder;
// - a header cell's UISizeConstraint MinSize widens its whole column; MaxSize keeps a cell smaller, at its top left;
// - MajorAxis ColumnMajor: the siblings are columns;
// - without fill, a cell is the box's size (the table reaches outside it).
export default async function (t) {
  const fail = [];
  const check = (ok, what) => { console.log((ok ? 'ok   ' : 'FAIL ') + what); if (!ok) fail.push(what); };
  const run = async (src, n = 2) => { await t.eval(s => window.studio.vm.run('ut', s), src); if (n) await t.sim(n); };
  const said = tag => (t.logs.filter(l => l.includes(`[luau] ${tag} `)).pop() || '').replace(new RegExp(`^.*\\[luau\\] ${tag} ?`), '');
  await t.sim(10);
  await run(`local g = Instance.new("ScreenGui") g.Name = "T" g.Parent = game.Players.LocalPlayer.PlayerGui
    local box = Instance.new("Frame") box.Name = "Box" box.Size = UDim2.fromOffset(300, 120) box.Position = UDim2.fromOffset(100, 100) box.BackgroundColor3 = Color3.fromRGB(251, 246, 236) box.Parent = g
    local tl = Instance.new("UITableLayout") tl.FillEmptySpaceColumns = true tl.FillEmptySpaceRows = true tl.SortOrder = Enum.SortOrder.LayoutOrder tl.Padding = UDim2.fromOffset(6, 4) tl.Parent = box
    local colors = { Color3.fromRGB(227, 107, 69), Color3.fromRGB(46, 139, 135), Color3.fromRGB(42, 36, 32) }
    for r = 1, 2 do
      local row = Instance.new("Frame") row.Name = "Row" .. r row.LayoutOrder = r row.BackgroundTransparency = 1 row.Parent = box
      for c = 1, 3 do local cell = Instance.new("TextLabel") cell.Name = "C" .. r .. c cell.LayoutOrder = 4 - c cell.Text = r .. "," .. c cell.BackgroundColor3 = colors[c] cell.Parent = row end
    end
    _G.box, _G.tl = box, tl
    _G.show = function(tag)
      local out = {}
      for r = 1, 2 do for c = 1, 3 do local x = box["Row" .. r]["C" .. r .. c] local f = math.floor table.insert(out, f(x.AbsolutePosition.X - box.AbsolutePosition.X) .. "," .. f(x.AbsolutePosition.Y - box.AbsolutePosition.Y) .. "," .. f(x.AbsoluteSize.X) .. "," .. f(x.AbsoluteSize.Y)) end end
      print(tag, table.concat(out, " "), math.floor(tl.AbsoluteContentSize.X), math.floor(tl.AbsoluteContentSize.Y))
    end`, 2);
  await t.frames(1); await run(`_G.show("fill")`, 1);
  // Columns: (300 - 2*6)/3 = 96 wide; rows (120 - 4)/2 = 58 tall. LayoutOrder 4-c: C13 first, C11 last.
  check(said('fill') === '204,0,96,58 102,0,96,58 0,0,96,58 204,62,96,58 102,62,96,58 0,62,96,58 300 120', `filled: cells share the box, padding between, rows under each other, cells in LayoutOrder (${said('fill')})`);
  await t.golden('uitable', { text: true });
  await run(`local mn = Instance.new("UISizeConstraint") mn.MinSize = Vector2.new(130, 0) mn.Parent = _G.box.Row1.C11
    local mx = Instance.new("UISizeConstraint") mx.MaxSize = Vector2.new(40, 30) mx.Parent = _G.box.Row2.C22`, 2);
  await t.frames(1); await run(`_G.show("constrained")`, 1);
  const c = said('constrained').split(' ');
  check(c[2] === '0,0,96,58' && c[0] === '204,0,130,58' && c[3] === '204,62,130,58' && c[4] === '102,62,40,30', `a header cell's MinSize widens its column; a MaxSize cell stays smaller at its top left (${said('constrained')})`);
  await run(`_G.box.Row1.C11.UISizeConstraint:Destroy() _G.box.Row2.C22.UISizeConstraint:Destroy() _G.tl.MajorAxis = Enum.TableMajorAxis.ColumnMajor`, 2);
  await t.frames(1); await run(`_G.show("columns")`, 1);
  // Two columns (the rows are columns now) of three cells: (300-6)/2 = 147 wide, (120-8)/3 = 37.33 tall.
  const k = said('columns').split(' ');
  check(k[2] === '0,0,147,37' && k[1] === '0,41,147,37' && k[5] === '153,0,147,37', `MajorAxis ColumnMajor: the siblings are columns (${said('columns')})`);
  await run(`_G.tl.MajorAxis = Enum.TableMajorAxis.RowMajor _G.tl.FillEmptySpaceColumns = false _G.tl.FillEmptySpaceRows = false`, 2);
  await t.frames(1); await run(`_G.show("nofill")`, 1);
  const f = said('nofill').split(' ');
  check(f[2] === '0,0,300,120' && f[6] === '912', `without fill a cell is the box's size, the table reaching outside it (${f[2]}; width ${f[6]})`);
  check(!t.logs.some(l => /\[luau\].*(\berror\b|attempt to)/i.test(l)), 'no script errors');
  if (fail.length) throw new Error(fail.length + ' check(s) failed: ' + fail.join('; '));
}
