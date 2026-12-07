// Accessories on the player's character (runtime/accessories.js):
// - the character has Roblox's named attachments (HatAttachment on the Head, ...);
// - Humanoid:AddAccessory welds a hat's Handle to the Head; while the character walks the hat stays on the head (the
//   same offset from it), and its Handle has no physics body;
// - an Accessory parented into the character by a script is worn too;
// - a part a script welds to an arm follows it, and the character stays upright;
// - its weld destroyed, out of the character and set aside, it falls, a loose part again;
// - an old Hat with no Attachment is welded by AttachmentPoint (its AttachmentPos and axes are views of it).
export default async function (t) {
  const fail = [];
  const check = (ok, what) => { console.log((ok ? 'ok   ' : 'FAIL ') + what); if (!ok) fail.push(what); };
  const run = async src => { await t.eval(s => window.studio.vm.run('acc', s), src); await t.sim(1); };
  const said = tag => (t.logs.filter(l => l.includes(`[luau] ${tag} `)).pop() || '').replace(new RegExp(`^.*\\[luau\\] ${tag} ?`), '');
  await t.sim(30);
  await run(`local ch = game.Players.LocalPlayer.Character
    local function hat(name, att, y)
      local a = Instance.new("Accessory") a.Name = name
      local h = Instance.new("Part") h.Name = "Handle" h.Size = Vector3.new(1.6, 0.4, 1.6) h.CFrame = CFrame.new(30, 3, 30) h.Parent = a
      local at = Instance.new("Attachment") at.Name = att at.Position = Vector3.new(0, y, 0) at.Parent = h
      return a
    end
    ch.Humanoid:AddAccessory(hat("Cap", "HatAttachment", -0.2))
    print("atts", ch.Head:FindFirstChild("HatAttachment") ~= nil, ch:FindFirstChild("HumanoidRootPart"):FindFirstChild("RootAttachment") ~= nil)`);
  check(said('atts') === 'true true', `the character has its named attachments (HatAttachment on the Head, RootAttachment) (${said('atts')})`);
  const offset = name => t.eval(n => {
    const S = window.studio, ch = S.players.model, acc = ch.children.find(c => c.props.Name === n), h = acc && acc.children.find(c => c.props.Name === 'Handle'), head = ch.children.find(c => c.props.Name === 'Head');
    if (!h) return null;
    const a = h.props.CFrame, b = head.props.CFrame, e = S.world.parts.get(h), att = nm => head.children.find(c => c.props.Name === nm).props.CFrame.y;
    return { d: [a.x - b.x, a.y - b.y, a.z - b.z], body: !!(e && e.body), held: !!h.held, hat: att('HatAttachment'), hair: att('HairAttachment') };
  }, name);
  const o0 = await offset('Cap');
  await t.page.keyboard.down('KeyW'); await t.sim(60, 'live'); await t.page.keyboard.up('KeyW'); await t.sim(5, 'live');
  const o1 = await offset('Cap');
  const dd = o0 && o1 ? Math.hypot(...o0.d.map((v, i) => v - o1.d[i])) : 99;
  check(o0 && Math.abs(o0.d[1] - (o0.hat + 0.2)) < 0.05 && dd < 0.05 && !o1.body && o1.held, `AddAccessory: the cap sits on the head (its HatAttachment + 0.2 over its centre) and stays there while walking; no physics body (${o0 && o0.d.map(v => v.toFixed(2))}, hat ${o0 && o0.hat}; moved ${dd.toFixed(3)}; body ${o1 && o1.body})`);
  // Parented in by a script: worn on the next frame.
  await run(`local a = Instance.new("Accessory") a.Name = "Halo"
    local h = Instance.new("Part") h.Name = "Handle" h.Size = Vector3.new(2, 0.2, 2) h.CFrame = CFrame.new(-30, 3, 30) h.Parent = a
    local at = Instance.new("Attachment") at.Name = "HairAttachment" at.Position = Vector3.new(0, -1, 0) at.Parent = h
    a.Parent = game.Players.LocalPlayer.Character`);
  await t.sim(2);
  const o2 = await offset('Halo');
  check(o2 && Math.abs(o2.d[1] - (o2.hair + 1)) < 0.05 && o2.held, `an Accessory parented into the character is worn (1 over its HairAttachment) (${o2 && o2.d.map(v => v.toFixed(2))})`);
  // A script's Weld from an arm to a part: the part follows the arm through the weld, has no body, and the character
  // stays upright (its assembly isn't made a physics body).
  await run(`local ch = game.Players.LocalPlayer.Character
    local arm = ch:FindFirstChild("Left Arm") or ch:FindFirstChild("LeftHand")
    local s = Instance.new("Part") s.Name = "Shield" s.Size = Vector3.new(0.4, 2, 2) s.CFrame = CFrame.new(-20, 3, 0) s.Parent = workspace
    local w = Instance.new("Weld") w.Part0 = arm w.Part1 = s w.C0 = CFrame.new(-0.7, 0, 0) w.Parent = arm`);
  await t.page.keyboard.down('KeyW'); await t.sim(40, 'live'); await t.page.keyboard.up('KeyW'); await t.sim(5, 'live');
  const sh = await t.eval(() => {
    const S = window.studio, ch = S.players.model, arm = ch.children.find(c => c.props.Name === 'Left Arm' || c.props.Name === 'LeftHand');
    const s = S.dm.workspace.children.find(c => c.props.Name === 'Shield'), l = arm.props.CFrame.inverse().mul(s.props.CFrame), head = ch.children.find(c => c.props.Name === 'Head');
    return { local: [l.x, l.y, l.z].map(v => +v.toFixed(2)), held: !!s.held, up: +head.props.CFrame.m[7].toFixed(2) };
  });
  check(Math.abs(sh.local[0] + 0.7) < 0.01 && Math.abs(sh.local[1]) < 0.01 && sh.held && sh.up > 0.9, `a script's Weld from the arm: the part follows it (${sh.local}), no body, the character upright (head up ${sh.up})`);
  // Taken off: it falls.
  await run(`local a = game.Players.LocalPlayer.Character.Cap a.Handle.AccessoryWeld:Destroy() a.Parent = workspace a.Handle.CFrame = CFrame.new(20, 10, 20) print("y0", a.Handle.Position.Y)`);
  await t.sim(60);
  await run(`print("y1", workspace.Cap.Handle.Position.Y, workspace.Cap.Handle:FindFirstChild("AccessoryWeld") ~= nil)`);
  const [y1] = said('y1').split(' ').map(Number), y0 = +said('y0');
  check(y1 < y0 - 2, `its weld destroyed and out of the character, the cap falls (y ${y0.toFixed(2)} -> ${y1.toFixed(2)})`);
  // An old Hat (a classic hat giver's): its Handle has no Attachment; AttachmentPos (0, -0.25, 0) puts it a quarter stud
  // above the Head's HatAttachment. AttachmentPoint and its views follow each other.
  await run(`local h = Instance.new("Hat") h.Name = "OldHat" local p = Instance.new("Part") p.Name = "Handle" p.Size = Vector3.new(1, 0.4, 1) p.Parent = h
    h.AttachmentPos = Vector3.new(0, -0.25, 0) h.AttachmentForward = Vector3.new(1, 0, 0)
    print("views", tostring(h.AttachmentPoint.Position), string.format("%.2f %.2f %.2f", h.AttachmentRight.X, h.AttachmentRight.Y, h.AttachmentRight.Z), string.format("%.2f", h.AttachmentPoint.LookVector.X))
    h.AttachmentForward = Vector3.new(0, 0, -1) h.Parent = game.Players.LocalPlayer.Character`);
  await t.sim(5);
  await run(`local c = game.Players.LocalPlayer.Character local head, hh = c.Head, c.OldHat.Handle local a = head:FindFirstChild("HatAttachment")
    local l = (head.CFrame * (a and a.CFrame or CFrame.new(0, head.Size.Y / 2, 0))):PointToObjectSpace(hh.Position)
    print("oldhat", hh:FindFirstChild("AccessoryWeld") ~= nil, string.format("%.2f %.2f %.2f", l.X, l.Y, l.Z))`);
  check(said('views') === '0, -0.25, 0 0.00 0.00 1.00 1.00', `Accoutrement views: AttachmentPos is AttachmentPoint's position; AttachmentForward (1, 0, 0) turns it (Right (0, 0, 1)) (${said('views')})`);
  check(said('oldhat').replace(/-0\.00/g, '0.00') === 'true 0.00 0.25 0.00', `an old Hat with no Attachment: welded a quarter stud above the HatAttachment (${said('oldhat')})`);
  if (fail.length) throw new Error(fail.length + ' failed');
}
