// Scripts in the editor (web/editor/scripteditor.js, panels.js), through the real UI: the Explorer's
// + opens Insert Object, whose search finds Script; inserting one under ServerScriptService gives
// Studio's `print("Hello world!")` and opens it in the script editor; typed code with a syntax
// error shows Luau's own message and marks the line; fixed, it says no errors; Close writes the
// Source as one undo step, which Undo takes back and Redo restores; double-click (desktop) or
// Edit Script (any) opens it again; Play, with an edit still open, runs the script as edited, and
// the player's Output window shows its print, a warning and a run-time error; clicking an error
// goes back to the editor with that script open at its line. Hovering a word (desktop) or pressing and
// holding it (phone) shows its typed signature and summary; autocomplete shows them too. Inserting a ParticleEmitter gives Studio's
// LightInfluence 1, and it emits while editing.
export default async function (t) {
  const fail = [];
  const check = (ok, what) => { console.log((ok ? 'ok   ' : 'FAIL ') + what); if (!ok) fail.push(what); };
  const E = (fn, arg) => t.eval(fn, arg);
  const phone = await E(() => matchMedia('(max-width:760px)').matches);
  const btn = async sel => { if (phone) await t.page.tap(sel); else await t.page.click(sel); await E(() => window.editor.frames(1)); };
  const st = () => E(() => { const ed = window.editor, sss = ed.dm.service('ServerScriptService'), s = sss.children.find(c => c.ClassName === 'Script');
    return { src: s ? s.props.Source : null, n: sss.children.length, open: !document.getElementById('scripteditor').hidden, steps: ed.commands.history.past.length, status: document.querySelector('#scripteditor .se-status').textContent, menu: !document.getElementById('insertmenu').hidden }; });
  const CODE = 'local p = Instance.new("Part")\np.Name = "FromScript"\np.Anchored = true\np.Parent = workspace\nprint("made " .. p.Name)\n';

  if (phone) await btn('#ui [data-act=panels]');
  const steps0 = (await st()).steps;
  // The Explorer's + on ServerScriptService: Insert Object, searched.
  await E(() => { const ed = window.editor; ed.commands.run('select', { items: [ed.dm.service('ServerScriptService')] }); ed.explorer.update(); });
  const row = `#explorer [data-h="${await E(() => window.editor.dm.service('ServerScriptService').handle)}"]`;
  await btn(row + ' .add');
  check((await st()).menu, 'the + on a row opens Insert Object');
  await t.page.fill('#insertmenu input', 'script');
  const found = await E(() => [...document.querySelectorAll('#insertmenu [data-class]')].map(b => b.dataset.class));
  check(found.join() === 'LocalScript,ModuleScript,Script', `its search finds the script classes (${found})`);
  await btn('#insertmenu [data-class=Script]');
  await t.page.waitForFunction(() => window.editor.scriptEditor.active);
  const s1 = await st();
  check(s1.n === 1 && s1.src === 'print("Hello world!")\n' && s1.open && !s1.menu && s1.steps === steps0 + 1 && s1.status === 'No errors', `Script inserted under ServerScriptService with Studio's Hello world, opened, one undo step ("${s1.status}")`);

  // Type over it: first with an unfinished `if`.
  await E(() => window.editor.scriptEditor.view.focus());
  await t.page.keyboard.press('ControlOrMeta+a');
  await t.page.keyboard.type('if true then\nprint("oops")\n');
  await t.page.waitForTimeout(700);
  const s2 = await st(), marked = await E(() => document.querySelectorAll('#scripteditor .cm-lint-marker-error').length);
  check(/^Line \d+: Expected 'end'/.test(s2.status) && marked > 0 && s2.src === 'print("Hello world!")\n', `a syntax error shows Luau's message ("${s2.status}") and marks the line; the Source isn't written yet`);
  const auto = await E(() => window.editor.scriptEditor.text);
  check(/\n {2,}print\("oops"\)/.test(auto), `the editor indents inside the if (${JSON.stringify(auto)})`);
  // Replace it with working code (typed line by line, so the editor's auto-indent doesn't nest it).
  await t.page.keyboard.press('ControlOrMeta+a'); await t.page.keyboard.press('Backspace');
  await E(code => { const v = window.editor.scriptEditor.view; v.dispatch({ changes: { from: 0, to: v.state.doc.length, insert: code } }); }, CODE);
  await t.page.waitForTimeout(700);
  check((await st()).status === 'No errors', 'fixed, it says no errors');
  await t.golden('editor-script');

  // Autocomplete from the engine and the place: "workspace.Base" offers the real Baseplate; picking it inserts it.
  await E(() => { const v = window.editor.scriptEditor.view; v.dispatch({ selection: { anchor: v.state.doc.length } }); v.focus(); });
  await t.page.keyboard.type('workspace.Base');
  await t.page.waitForSelector('#scripteditor .cm-tooltip-autocomplete', { timeout: 5000 }).catch(() => {});
  const offered = await E(() => [...document.querySelectorAll('#scripteditor .cm-tooltip-autocomplete li')].map(li => li.textContent));
  check(offered.some(o => o.startsWith('Baseplate')), `typing "workspace.Base" offers the place's Baseplate (${offered.slice(0, 4)})`);
  const li = '#scripteditor .cm-tooltip-autocomplete li:first-child';
  if (phone) await t.page.tap(li); else await t.page.click(li);
  check((await E(() => window.editor.scriptEditor.text)).endsWith('workspace.Baseplate'), 'picking it completes the line to workspace.Baseplate');
  await t.page.keyboard.type(':Fin');
  await t.page.waitForTimeout(300);
  const methods = await E(() => [...document.querySelectorAll('#scripteditor .cm-tooltip-autocomplete li')].map(li => li.textContent));
  check(methods.some(o => o.startsWith('FindFirstChild')) && !methods.some(o => o.startsWith('Anchored')), `after a colon it offers the Part's methods (${methods.slice(0, 3)})`);
  await E(code => { const v = window.editor.scriptEditor.view; v.dispatch({ changes: { from: 0, to: v.state.doc.length, insert: code } }); }, CODE); // back to the working script
  // Script analysis: Luau's type checker against the engine and this place. A misspelt child of the
  // workspace is a warning on its line (the place has a Baseplate, not a Baseplat).
  await E(code => { const v = window.editor.scriptEditor.view; v.dispatch({ changes: { from: 0, to: v.state.doc.length, insert: code + 'workspace.Baseplat.Anchored = true\n' } }); }, CODE);
  await t.page.waitForFunction(() => document.querySelector('#scripteditor .se-status').classList.contains('warn'), null, { timeout: 15000 }).catch(() => {});
  const an = await E(() => ({ status: document.querySelector('#scripteditor .se-status').textContent, marks: document.querySelectorAll('#scripteditor .cm-lintRange-warning').length }));
  check(/^Line 6: Key 'Baseplat' not found in class 'Workspace'/.test(an.status) && an.marks > 0, `script analysis warns about a misspelt child on its line ("${an.status}", ${an.marks} marked)`);
  await E(code => { const v = window.editor.scriptEditor.view; v.dispatch({ changes: { from: 0, to: v.state.doc.length, insert: code } }); }, CODE);
  await t.page.waitForFunction(() => document.querySelector('#scripteditor .se-status').textContent === 'No errors', null, { timeout: 5000 }).catch(() => {});
  check((await E(() => document.querySelector('#scripteditor .se-status').textContent)) === 'No errors', 'fixed, the warning goes');
  // Hover (a mouse), or press and hold (a phone): what the word is, with its typed signature (Roblox's
  // types) and its one-line summary (Roblox's docs). A method call is added for this, then taken out.
  const WITH_CALL = CODE + 'p:PivotTo(CFrame.new(0, 5, 0))\n';
  await E(code => { const v = window.editor.scriptEditor.view; v.dispatch({ changes: { from: 0, to: v.state.doc.length, insert: code } }); }, WITH_CALL);
  const wordAt = (word, at = 3) => E(([w, at]) => { const v = window.editor.scriptEditor.view, i = v.state.doc.toString().indexOf(w) + at, c = v.coordsAtPos(i); return [(c.left + c.right) / 2, (c.top + c.bottom) / 2]; }, [word, at]);
  const tipText = () => E(() => { const h = document.querySelector('#scripteditor .se-hover'); return h ? h.innerText.replace(/\n+/g, ' | ') : null; });
  const tipFits = () => E(() => { const r = document.querySelector('#scripteditor .se-hover').getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth && r.top >= 0 && r.bottom <= innerHeight; });
  const ANCHORED = 'Part.Anchored: boolean | Determines whether a part is immovable by physics. | property of BasePart';
  // An overloaded datatype constructor lists every form (the hover's title keeps its lines).
  const CFNEW = /^CFrame\.new\(\): CFrame \| CFrame\.new\(pos: Vector3\): CFrame \| .*CFrame\.new\(x: number, y: number, z: number\): CFrame \| .* \| Returns a CFrame with no rotation with the position of the provided Vector3\. \| in the CFrame datatype.s library$/;
  const PIVOT = 'Part:PivotTo(targetCFrame: CFrame): () | Transforms the PVInstance along with all of its descendant PVInstances such that the pivot is now located at the specified CFrame. | method of BasePart';
  if (!phone) {
    for (const [word, want] of [['Anchored', ANCHORED], ['PivotTo', PIVOT]]) {
      await t.page.mouse.click(5, 700); // move the pointer off the text first
      await t.page.waitForFunction(() => !document.querySelector('#scripteditor .se-hover'), null, { timeout: 3000 }).catch(() => {});
      await t.page.mouse.move(...await wordAt(word), { steps: 4 });
      await t.page.waitForSelector('#scripteditor .se-hover', { timeout: 3000 }).catch(() => {});
      const tip = await tipText();
      check(tip === want && await tipFits(), `hovering "${word}" shows its signature and summary, on screen (${tip})`);
    }
    await t.page.mouse.click(5, 700);
    await t.page.waitForFunction(() => !document.querySelector('#scripteditor .se-hover'), null, { timeout: 3000 }).catch(() => {});
    await t.page.mouse.move(...await wordAt('CFrame.new', 8), { steps: 4 });
    await t.page.waitForSelector('#scripteditor .se-hover', { timeout: 3000 }).catch(() => {});
    const cfTip = await tipText();
    check(CFNEW.test(cfTip || '') && await tipFits(), `hovering CFrame.new lists its forms, one per line, typed, on screen (${(cfTip || '').slice(0, 120)}...)`);
    await t.shot('editor-script-hover-overloads');
    await t.shot('editor-script-hover');
    await t.page.mouse.click(5, 700);
  } else {
    const cdp = await t.page.context().newCDPSession(t.page), tp = (type, p) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: p ? [{ x: p[0], y: p[1], id: 1 }] : [] });
    const hold = async (p, ms) => { await tp('touchStart', p); await t.page.waitForTimeout(ms); await tp('touchEnd'); await t.page.waitForTimeout(100); };
    await hold(await wordAt('PivotTo'), 150); await t.page.waitForTimeout(700); // a tap isn't a hold (waited past the hold time)
    check(await tipText() === null, 'on a phone, a tap on a word shows nothing');
    await hold(await wordAt('PivotTo'), 800);
    const tip = await tipText();
    check(tip === PIVOT && await tipFits(), `pressing and holding "PivotTo" shows its signature and summary, on screen (${tip})`);
    await t.shot('editor-script-hold');
    await hold(await wordAt('Anchored'), 800);
    check(await tipText() === ANCHORED, `holding another word shows that one instead (${await tipText()})`);
    await hold(await wordAt('CFrame.new', 8), 800);
    check(CFNEW.test(await tipText() || '') && await tipFits(), `holding CFrame.new lists its forms, on screen (${(await tipText() || '').slice(0, 100)}...)`);
    await t.shot('editor-script-hold-overloads');
    await hold(await wordAt('print'), 80);
    check(await tipText() === null, 'the next tap puts it away');
  }
  // Autocomplete: a method's option shows its typed signature, and its summary beside the list.
  await E(() => { const v = window.editor.scriptEditor.view; v.dispatch({ selection: { anchor: v.state.doc.length } }); v.focus(); });
  await t.page.keyboard.type('p:Piv');
  await t.page.waitForSelector('#scripteditor .cm-completionInfo', { timeout: 5000 }).catch(() => {});
  const ac = await E(() => { const li = document.querySelector('#scripteditor .cm-tooltip-autocomplete li[aria-selected]'), info = document.querySelector('#scripteditor .cm-completionInfo'), r = info && info.getBoundingClientRect();
    return { label: li && li.querySelector('.cm-completionLabel').textContent, detail: li && li.querySelector('.cm-completionDetail') && li.querySelector('.cm-completionDetail').textContent, info: info && info.textContent, fits: !!r && r.left >= 0 && r.right <= innerWidth + 1 && r.top >= 0 && r.bottom <= innerHeight, ...(r && !(r.left >= 0 && r.right <= innerWidth + 1) ? { rect: [r.left, r.right, innerWidth] } : {}) }; });
  check(ac.label === 'PivotTo' && ac.detail === '(targetCFrame: CFrame): ()' && /^Transforms the PVInstance/.test(ac.info || '') && ac.fits, `autocomplete offers PivotTo with its signature and, beside the list, its summary on screen (${JSON.stringify(ac)})`);
  await t.shot('editor-script-complete');
  await t.page.keyboard.press('Escape');
  await E(code => { const v = window.editor.scriptEditor.view; v.dispatch({ changes: { from: 0, to: v.state.doc.length, insert: code } }); }, CODE); // back to the working script

  // Close writes the Source: one step, which Undo and Redo move.
  await btn('#scripteditor [data-se=close]');
  const s3 = await st();
  check(!s3.open && s3.src === CODE && s3.steps === s1.steps + 1, 'Close writes the Source as one undo step');
  if (phone) await btn('#ui [data-act=undo]'); else { await t.page.keyboard.press('Control+z'); await E(() => window.editor.frames(1)); }
  check((await st()).src === 'print("Hello world!")\n', 'Undo takes the edit back');
  await E(() => { const ed = window.editor; ed.commands.run('select', { items: [ed.dm.service('ServerScriptService').children[0]] }); ed.properties.update(); });
  await btn('#properties [data-edit]');
  check((await E(() => window.editor.scriptEditor.text)) === 'print("Hello world!")\n' && !(await E(() => document.querySelector('#scripteditor .se-tab.on').textContent.includes('•'))), 'its tab, kept while the editor was closed, follows the Undo (no stale text to write back)');
  await btn('#scripteditor [data-se=close]');
  if (phone) await btn('#ui [data-act=redo]'); else { await t.page.keyboard.press('Control+y'); await E(() => window.editor.frames(1)); }
  check((await st()).src === CODE, 'Redo puts it back');

  // Open again: double-click its row (desktop), or Edit Script in Properties.
  await E(() => { const ed = window.editor; ed.commands.run('select', { items: [ed.dm.service('ServerScriptService').children[0]] }); ed.explorer.update(); ed.properties.update(); });
  if (!phone) {
    await t.page.dblclick(`#explorer [data-h="${await E(() => window.editor.dm.service('ServerScriptService').children[0].handle)}"] .cls`);
    check((await st()).open && (await E(() => window.editor.scriptEditor.text)) === CODE, 'double-clicking the script opens it with its Source');
    await btn('#scripteditor [data-se=close]');
  }
  await btn('#properties [data-edit]');
  const s4 = await st();
  check(s4.open && s4.steps === s3.steps, 'Edit Script opens it; closing unchanged adds no step');
  // A second script that warns and then fails at run time, for the Output window.
  await E(() => { const ed = window.editor; ed.commands.run('insert', { className: 'Script', parent: ed.dm.service('ServerScriptService'), props: { Name: 'Broken', Source: 'warn("careful")\nlocal t = nil\nprint(t.field)\n' } }); });
  // Tabs: Broken opens beside the Script (desktop: double-click it in the Explorer, which stays beside
  // the editor; phone: close, select it, Edit Script; the Script's tab is still there).
  const brokenH = await E(() => window.editor.dm.service('ServerScriptService').children.find(c => c.props.Name === 'Broken').handle);
  if (!phone) { await E(() => window.editor.explorer.update()); await t.page.dblclick(`#explorer [data-h="${brokenH}"] .cls`); }
  else { await btn('#scripteditor [data-se=close]'); await E(h => { const ed = window.editor; ed.commands.run('select', { items: [ed.dm.byHandle[h]] }); ed.properties.update(); }, brokenH); await btn('#properties [data-edit]'); }
  const tabs = () => E(() => [...document.querySelectorAll('#scripteditor .se-tab')].map(t => [t.firstChild.textContent.replace(' •', '') + (t.textContent.includes('•') ? '•' : ''), t.classList.contains('on')]));
  let tb = await tabs();
  check(tb.length === 2 && tb[0][0] === 'Script' && tb[1][0] === 'Broken' && tb[1][1] && (await E(() => window.editor.scriptEditor.text)).startsWith('warn("careful")'), `a second script opens in its own tab beside the first (${JSON.stringify(tb)})`);
  await btn('#scripteditor .se-tab[data-tab="0"]');
  check((await E(() => window.editor.scriptEditor.text)) === CODE && (await tabs())[0][1], 'clicking a tab shows that script');
  await E(() => window.editor.scriptEditor.view.focus());
  // Edited and left open: Play writes it first, so the game runs what's on screen.
  await E(() => { const v = window.editor.scriptEditor.view, d = v.state.doc.toString(), i = d.indexOf('FromScript'); v.dispatch({ changes: { from: i, to: i + 'FromScript'.length, insert: 'Played' } }); });
  tb = await tabs();
  check(tb[0][0] === 'Script•' && tb[1][0] === 'Broken', `an unsaved edit marks its tab (${tb.map(x => x[0])})`);
  await btn('#scripteditor [data-tab-close="1"]');
  tb = await tabs();
  check(tb.length === 1 && tb[0][0] === 'Script•' && (await E(() => window.editor.scriptEditor.text)).includes('Played'), 'its × closes Broken\'s tab; the edited Script stays open, still unsaved');

  // Play runs it.
  if (phone) await btn('#ui [data-act=panels]');
  if (phone) await t.page.tap('#ui [data-act=play]'); else await t.page.click('#ui [data-act=play]'); // the page becomes the player
  await t.page.waitForFunction(() => window.studio && (window.studio.ready || window.studio.error), null, { timeout: 120000 });
  await E(() => window.studio.sim(5));
  const made = await E(() => !!window.studio.dm.workspace.children.find(c => c.props.Name === 'Played'));
  check(made && t.logs.some(l => l.includes('made Played')), 'Play, with the editor still open, runs the script as edited: its part is in the workspace and its print in the output');
  // Studio's Output window: the print, the warning (orange) and the error with its script and line (red).
  const out = await E(() => { const o = document.getElementById('output'); return o && { closed: o.classList.contains('closed'), lines: [...o.querySelectorAll('.out-line')].map(l => [l.className, l.textContent]) }; });
  const has = (re, cls) => out && out.lines.some(([c, t]) => re.test(t) && c.split(' ').filter(k => k !== 'link').join(' ') === cls);
  check(out && has(/^\d\d:\d\d:\d\d\.\d{3}  made Played$/, 'out-line') && has(/careful/, 'out-line warn') && has(/^\d\d:\d\d:\d\d\.\d{3}  ServerScriptService\.Broken:3: attempt to index nil with 'field'/, 'out-line err'),
    `Play from the editor shows the Output window: the print timestamped, the warning orange, the error red with its script and line (${out && out.lines.length} lines)`);
  check(out && out.closed === phone, `it starts ${phone ? 'hidden on a phone' : 'open on desktop'}`);
  if (phone) await t.page.tap('#output [data-out=toggle]'); else await t.page.click('#output [data-out=toggle]');
  check(await E(p => document.getElementById('output').classList.contains('closed') === !p, phone), 'Hide/Show toggles it');
  if (await E(() => document.getElementById('output').classList.contains('closed'))) { if (phone) await t.page.tap('#output [data-out=toggle]'); else await t.page.click('#output [data-out=toggle]'); } // shown again
  if (!phone) { await t.page.click('#output [data-out=clear]'); check(await E(() => document.querySelectorAll('#output .out-line').length === 0), 'Clear empties it'); }
  await E(() => { window.studio.vm.run('clearout', 'print("before clearing") game:GetService("LogService"):ClearOutput()'); });
  check(await E(() => document.querySelectorAll('#output .out-line').length === 0), 'LogService:ClearOutput empties it too');
  // An error line is a link: it goes back to the editor with that script open at that line (Studio's Output).
  await E(() => { window.studio.vm.run('=ServerScriptService.Broken', 'local a = 1\nerror("again")'); });
  const link = '#output .out-line.link:last-child';
  if (phone) await t.page.tap(link); else await t.page.click(link);
  await t.page.waitForFunction(() => window.editor && (window.editor.ready || window.editor.error), null, { timeout: 120000 });
  const back = await E(() => { const se = window.editor.scriptEditor, v = se.view; return { open: se.active, name: se.inst && se.inst.props.Name, line: v && v.state.doc.lineAt(v.state.selection.main.head).number }; });
  check(back.open && back.name === 'Broken' && back.line === 2, `clicking an error in the Output returns to the editor with that script open at its line (${back.name}, line ${back.line})`);
  // Insert Object makes a ParticleEmitter lit (LightInfluence 1, as Studio's tools do; Instance.new gives 0), and it runs while editing.
  const pe = await E(() => {
    const ed = window.editor, part = ed.commands.run('insert', { className: 'Part' }), e = ed.commands.run('insert', { className: 'ParticleEmitter', parent: part });
    ed.frames(60);
    return { li: e.props.LightInfluence, n: ed.particles.count(e), made: e.parent === part };
  });
  check(pe.made && pe.li === 1 && pe.n >= 18 && pe.n <= 21, `Insert Object: a ParticleEmitter under a part, LightInfluence 1, emitting in the editor (${pe.n} particles after a second)`);
  if (fail.length) throw new Error(fail.length + ' check(s) failed');
}
