// Chat (web/datamodel.js, luau/lib_chat.h; mashup-research/ROBLOX_CHAT_2026-12-01.md), from Luau, against the creator
// docs: the default channels, commands and configurations; SendAsync's way through commands, callbacks and events;
// system messages; bubbles; the input bar's messages (Player.Chatted, the target channel, team channels); the legacy
// Chat service; a DateTime crossing to the engine and back.
import createLuau from '../web/luau.mjs';
import { DataModel, Instance, CF, V3 } from '../web/datamodel.js';
import { startLuau } from '../web/luau.js';

const out = [];
const dm = new DataModel();
const shown = [], bubbles = []; let cleared = 0;
dm.hooks.chatShow = m => shown.push({ prefix: m.props.PrefixText, text: m.props.Text, wp: m.props.ChatWindowMessageProperties });
dm.hooks.chatBubble = (target, m, color) => bubbles.push({ target: target.props.Name, text: m.props.Text, color, bp: m.props && m.props.BubbleChatMessageProperties });
dm.hooks.chatClear = () => { cleared++; };
const vm = await startLuau(createLuau, dm, (s, lvl) => out.push((lvl === 2 ? 'ERR ' : lvl === 1 ? 'WARN ' : '') + s));
const player = (name, id) => { const p = new Instance(dm, 'Player'); Object.assign(p.props, { Name: name, DisplayName: name, UserId: id }); dm.setParent(p, dm.service('Players')); return p; };
const pl = player('Ann', 42); dm.service('Players').props.LocalPlayer = pl;
player('Bo', 43);
// Ann's character (a bubble goes over its Head) and an NPC.
const body = (name) => { const m = new Instance(dm, 'Model'); m.props.Name = name; const h = new Instance(dm, 'Part'); h.props.Name = 'Head'; h.props.CFrame = new CF([0, 5, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1]); h.props.Size = new V3(2, 1, 1); dm.setParent(h, m); dm.setParent(m, dm.workspace); return m; };
pl.props.Character = body('Ann');
body('Guide');
let t = 0, fails = 0;
const frame = (n = 1) => { for (let i = 0; i < n; i++) { t += 1 / 60; dm.stepClock(1 / 60); dm.flushDeferred(); vm.step(t); vm.flush(); } };
const check = (ok, what) => { console.log((ok ? 'ok   ' : 'FAIL ') + what); if (!ok) fails++; };
const said = tag => out.filter(l => l === tag || l.startsWith(tag + ' ')).map(l => l.slice(tag.length + 1));
const errs = () => out.filter(l => l.startsWith('ERR '));
const run = (name, src, n = 4) => { vm.run(name, src); frame(n); };

// The chat starts as the page starts it (web/play.js).
run('start', 'game:GetService("TextChatService"):__ChatStart()');
run('defaults', `local tcs = game:GetService("TextChatService")
local ch = tcs.TextChannels
local names = {} for _, c in tcs:GetChildren() do if c:IsA("TextChatConfigurations") then table.insert(names, c.ClassName) end end
table.sort(names)
print("cfg", table.concat(names, ","))
print("chan", ch.RBXGeneral.ClassName, ch.RBXSystem.ClassName, #ch:GetChildren())
local cmds = {} for _, c in tcs.TextChatCommands:GetChildren() do table.insert(cmds, c.Name .. "=" .. c.PrimaryAlias .. "|" .. c.SecondaryAlias) end
table.sort(cmds)
print("cmds", #cmds, table.concat(cmds, " "))
local src = {} for _, s in ch.RBXGeneral:GetChildren() do table.insert(src, s.Name .. ":" .. s.UserId .. ":" .. tostring(s.CanSend)) end
table.sort(src)
print("src", table.concat(src, " "), #ch.RBXSystem:GetChildren())
print("ver", tcs.ChatVersion, pcall(function() tcs.ChatVersion = Enum.ChatVersion.LegacyChatService end))
local w = tcs.ChatWindowConfiguration
print("wcfg", w.Enabled, w.HorizontalAlignment, w.VerticalAlignment, w.TextSize, tcs.BubbleChatConfiguration.Enabled, tcs.BubbleChatConfiguration.BubbleDuration, tcs.BubbleChatConfiguration.MaxBubbles, tcs.ChatInputBarConfiguration.KeyboardKeyCode)`);
check(said('cfg')[0] === 'BubbleChatConfiguration,ChannelTabsConfiguration,ChatInputBarConfiguration,ChatWindowConfiguration', `the four configurations (${said('cfg')[0]})`);
check(said('chan')[0] === 'TextChannel TextChannel 2', `RBXGeneral and RBXSystem in TextChannels (${said('chan')[0]})`);
check(said('cmds')[0] === '9 RBXClearCommand=/clear|/cls RBXConsoleCommand=/console| RBXEmoteCommand=/emote|/e RBXHelpCommand=/help|/? RBXMuteCommand=/mute|/m RBXTeamCommand=/team|/t RBXUnmuteCommand=/unmute|/um RBXVersionCommand=/version|/v RBXWhisperCommand=/whisper|/w', `the nine default commands (${said('cmds')[0]})`);
check(said('src')[0] === 'Ann:42:true Bo:43:true 0', `each player has a TextSource in RBXGeneral, named by DisplayName (${said('src')[0]})`);
check(/^Enum\.ChatVersion\.TextChatService false/.test(said('ver')[0] || ''), `ChatVersion: TextChatService, read-only (${said('ver')[0]})`);
check(said('wcfg')[0] === 'true Enum.HorizontalAlignment.Left Enum.VerticalAlignment.Top 14 true 15 3 Enum.KeyCode.Slash', `configuration defaults from Roblox's API dump (${said('wcfg')[0]})`);

// SendAsync: SendingMessage; OnIncomingMessage twice (service, then channel); ShouldDeliverCallback per TextSource; Success;
// MessageReceived on the channel and the service; the window and a bubble over the sender.
run('send', `local tcs = game:GetService("TextChatService")
local general = tcs.TextChannels.RBXGeneral
local log = {}
tcs.SendingMessage:Connect(function(m) table.insert(log, "sending:" .. m.Status.Name) end)
tcs.OnIncomingMessage = function(m) table.insert(log, "svc:" .. m.Status.Name) local p = Instance.new("TextChatMessageProperties") p.Text = m.Text .. "!" return p end
general.ShouldDeliverCallback = function(m, to) table.insert(log, "deliver:" .. to.Name) return true end
general.MessageReceived:Connect(function(m) table.insert(log, "chan:" .. m.Status.Name) end)
tcs.MessageReceived:Connect(function(m) table.insert(log, "recv:" .. m.Text) end)
local m = general:SendAsync("hi there")
task.wait()
print("sent", m.Status.Name, m.Text, m.PrefixText, m.TextSource.Name, m.TextChannel.Name, #m.MessageId, typeof(m.Timestamp), math.abs(m.Timestamp.UnixTimestamp - os.time()) <= 5)
print("log", table.concat(log, " "))`, 6);
const sent = said('sent')[0] || '';
check(/^Success hi there! <font color="#[0-9A-F]{6}">Ann<\/font> Ann RBXGeneral 36 DateTime true$/.test(sent), `SendAsync: Success, the service callback's text, RBXGeneral's name colour, a 36-character id, a DateTime timestamp (${sent})`);
// (Events are deferred, as Roblox's default SignalBehavior: SendingMessage's handlers run at SendAsync's yield, after
// the first OnIncomingMessage; MessageReceived's when the sending script next yields.)
check(said('log')[0] === 'svc:Sending sending:Sending deliver:Ann deliver:Bo svc:Success chan:Success recv:hi there!', `the order: OnIncomingMessage (Sending), SendingMessage, ShouldDeliverCallback for each TextSource, OnIncomingMessage (Success), MessageReceived on the channel then TextChatService (${said('log')[0]})`);
check(shown.length === 1 && shown[0].text === 'hi there!' && /Ann/.test(shown[0].prefix), `shown in the window once (${JSON.stringify(shown)})`);
check(bubbles.length === 1 && bubbles[0].target === 'Ann' && bubbles[0].text === 'hi there!', `a bubble over the sender's character (${JSON.stringify(bubbles)})`);

// Rich text a user types is escaped; metadata over 200 characters; no TextSource; a callback's error.
run('edge', `local tcs = game:GetService("TextChatService")
tcs.OnIncomingMessage = nil
local general = tcs.TextChannels.RBXGeneral
print("esc", general:SendAsync("<b>x</b>").Text)
local long = general:SendAsync("secret", string.rep("m", 201))
print("long", long.Text == "", long.Metadata == "", long.Status.Name)
local lonely = Instance.new("TextChannel") lonely.Parent = tcs
print("nosrc", lonely:SendAsync("hello?").Status.Name)
general.OnIncomingMessage = function() error("callback broke") end
print("err", general:SendAsync("still here").Status.Name)
general.OnIncomingMessage = nil`, 12);
check(said('esc')[0] === '&lt;b&gt;x&lt;/b&gt;', `a user's rich text is escaped (${said('esc')[0]})`);
check(said('long')[0] === 'true true Success', `metadata over 200 characters: Text and Metadata empty (${said('long')[0]})`);
check(said('nosrc')[0] === 'InvalidTextChannelPermissions', `no TextSource in the channel: not sent (${said('nosrc')[0]})`);
check(said('err')[0] === 'Success' && errs().some(e => /callback broke/.test(e)), `an erroring OnIncomingMessage is reported and the message goes on (${said('err')[0]})`);

// Commands: a custom one (case-insensitive, the alias then a space or the end), the defaults (/cls, /help, /mute).
const before = shown.length;
run('cmd', `local tcs = game:GetService("TextChatService")
local general = tcs.TextChannels.RBXGeneral
local kill = Instance.new("TextChatCommand") kill.PrimaryAlias = "/kill" kill.SecondaryAlias = "/k" kill.Parent = tcs
kill.Triggered:Connect(function(src, text) print("kill", src.Name, text) end)
general:SendAsync("/KILL Bo")
general:SendAsync("/k")
general:SendAsync("/killer whale")
local off = Instance.new("TextChatCommand") off.PrimaryAlias = "/off" off.Enabled = false off.Parent = tcs
off.Triggered:Connect(function() print("off ran") end)
general:SendAsync("/off now")
general:SendAsync("/cls")
general:SendAsync("/help")
general:SendAsync("/mute Bo")
general:SendAsync("/mute Ann")
general:SendAsync("/e dance")`, 30);
check(said('kill').join('|') === 'Ann /KILL Bo|Ann /k', `a custom command's Triggered (source, unfiltered text); "/killer" isn't "/kill" (${said('kill').join('|')})`);
const after = shown.slice(before).map(s => s.text);
check(after.some(x => x === '/killer whale!' || x === '/killer whale') && after.some(x => x === '/off now') && !said('off ran').length, `a non-matching or disabled command's text is sent as a message (${JSON.stringify(after.slice(0, 2))})`);
check(cleared === 1, `/cls clears the window (${cleared})`);
const sys = after.filter(x => /<font color/.test(x));
check(sys.some(x => /Chat commands:/.test(x) && /\/clear or \/cls/.test(x) && /\/kill or \/k/.test(x)), `/help lists the commands, the custom one too (${JSON.stringify(sys[0])})`);
check(sys.some(x => /Bo is muted\./.test(x)) && sys.some(x => /#C4452F">You can't mute yourself\./.test(x)), `/mute: Bo muted; muting yourself is an error, in red (${JSON.stringify(sys.slice(1))})`);

// MatchMode, DeliverMessage, a command scoped to its channel, two commands matching one message.
const before2 = shown.length;
run('cmd2', `local tcs = game:GetService("TextChatService")
local general = tcs.TextChannels.RBXGeneral
local other = Instance.new("TextChannel") other.Name = "Other" other.Parent = tcs.TextChannels
local function cmd(alias, parent, props) local c = Instance.new("TextChatCommand") c.PrimaryAlias = alias for k, v in pairs(props or {}) do c[k] = v end c.Parent = parent
  c.Triggered:Connect(function(src, text) print("hit", alias, text) end) return c end
print("modes", Instance.new("TextChatCommand").MatchMode.Name, Instance.new("TextChatCommand").DeliverMessage)
cmd("wave", tcs, { MatchMode = Enum.TextChatCommandMatchMode.Exact })
cmd("hello", tcs, { MatchMode = Enum.TextChatCommandMatchMode.WholeWord, DeliverMessage = true })
cmd("/here", general) cmd("/there", other)
cmd("!go", tcs, { DeliverMessage = true }) cmd("!go", tcs)
local sends = 0 tcs.SendingMessage:Connect(function() sends += 1 end)
for _, m in ipairs({ "wave", "wave hi", "Well HELLO!", "hellothere", "/here", "/there", "!go now" }) do general:SendAsync(m) end
print("sends", sends)`, 40);
check(said('modes')[0] === 'StartsWith false', `MatchMode defaults to StartsWith, DeliverMessage to false (${said('modes')[0]})`);
check(said('hit').join('|') === 'wave wave|hello hello|/here /here|!go !go now', `Exact: only the whole message; WholeWord: the word before punctuation, not inside "hellothere"; DeliverMessage true: Triggered gets the alias as authored; a command inside a TextChannel only for that channel; of two matching commands, only the one that sinks fires, with the whole message (${said('hit').join('|')})`);
const after2 = shown.slice(before2).map(x => x.text.replace(/!$/, ''));
check(said('sends')[0] === '4' && ['wave hi', 'Well HELLO', 'hellothere', '/there'].every(x => after2.some(y => y.startsWith(x))) && !after2.some(y => y === 'wave' || y.startsWith('/here') || y.startsWith('!go')), `sunk messages aren't sent; the rest (DeliverMessage true included) go through SendingMessage and show (${said('sends')[0]} ${JSON.stringify(after2)})`);

// System messages: RBXSystem's grey, red for "Error" metadata; no source; MessageReceived fires.
run('sys', `local tcs = game:GetService("TextChatService")
local s = tcs.TextChannels.RBXSystem
local got = 0 s.MessageReceived:Connect(function() got += 1 end)
local a = s:DisplaySystemMessage("Welcome")
local b = s:DisplaySystemMessage("Oops", "Error.Bad")
task.wait()
print("sys", a.Text, b.Text, a.TextSource == nil, a.Status.Name, got)`);
check(said('sys')[0] === '<font color="#857A6E">Welcome</font> <font color="#C4452F">Oops</font> true Success 2', `DisplaySystemMessage (${said('sys')[0]})`);

// OnChatWindowAdded's properties stay on the message; DisplayBubble over an NPC with OnBubbleAdded's.
bubbles.length = 0;
run('props', `local tcs = game:GetService("TextChatService")
tcs.OnChatWindowAdded = function(m) local p = tcs.ChatWindowConfiguration:DeriveNewMessageProperties() p.TextColor3 = Color3.new(1, 0, 0) return p end
tcs.OnBubbleAdded = function(m, adornee) print("adornee", adornee and adornee.Name) local p = Instance.new("BubbleChatMessageProperties") p.TextSize = 24 return p end
tcs.BubbleDisplayed:Connect(function(part, m) print("displayed", part.Name, m.Text) end)
tcs.TextChannels.RBXSystem:DisplaySystemMessage("red")
tcs:DisplayBubble(workspace.Guide, "Hello, traveller")
task.wait()`);
check(shown.at(-1).wp && shown.at(-1).wp.ClassName === 'ChatWindowMessageProperties' && shown.at(-1).wp.props.TextColor3.r === 1, 'OnChatWindowAdded: its ChatWindowMessageProperties kept on the message');
check(bubbles.length === 1 && bubbles[0].target === 'Guide' && bubbles[0].bp && bubbles[0].bp.props.TextSize === 24 && said('adornee')[0] === 'Guide' && said('displayed')[0] === 'Guide Hello, traveller', `DisplayBubble: OnBubbleAdded with the adornee, BubbleDisplayed (${said('adornee')[0]}; ${said('displayed')[0]})`);

// AddUserAsync; the input bar (Player.Chatted, then RBXGeneral or TargetTextChannel).
run('bar', `local tcs = game:GetService("TextChatService")
tcs.OnChatWindowAdded = nil tcs.OnBubbleAdded = nil
local c = Instance.new("TextChannel") c.Name = "Lobby" c.Parent = tcs
local s, ok = c:AddUserAsync(42)
local s2 = c:AddUserAsync(42)
print("add", s.Name, ok, s == s2, select("#", c:AddUserAsync(999)), c:AddUserAsync(999))
game.Players.LocalPlayer.Chatted:Connect(function(msg, to) print("chatted", msg, to) end)
c.MessageReceived:Connect(function(m) print("lobby", m.Text) end)
tcs.TextChannels.RBXGeneral.MessageReceived:Connect(function(m) print("general", m.Text) end)`);
check(said('add')[0] === 'Ann true true 2 nil false', `AddUserAsync: one TextSource per user; nil, false for someone not here (${said('add')[0]})`);
dm.fire(dm.service('TextChatService'), '__Submit', ['hello all']); frame(4);
check(said('chatted')[0] === 'hello all nil' && said('general')[0] === 'hello all', `the bar: Player.Chatted, then RBXGeneral (${said('chatted')[0]}; ${said('general')[0]})`);
run('target', 'local tcs = game:GetService("TextChatService") tcs.ChatInputBarConfiguration.TargetTextChannel = tcs.Lobby');
dm.fire(dm.service('TextChatService'), '__Submit', ['in the lobby']); frame(4);
check(said('lobby')[0] === 'in the lobby', `TargetTextChannel takes the bar's messages (${said('lobby')[0]})`);
run('untarget', 'game:GetService("TextChatService").ChatInputBarConfiguration.TargetTextChannel = nil');

// Team channels: RBXTeam<colour> with the team's players; /t sends there, prefixed [Team].
run('team', `local team = Instance.new("Team") team.Name = "Red" team.TeamColor = BrickColor.new("Bright red") team.Parent = game:GetService("Teams")
game.Players.LocalPlayer.Neutral = false
game.Players.LocalPlayer.Team = team`, 4);
run('team2', `local c = game:GetService("TextChatService").TextChannels:FindFirstChild("RBXTeamBright red")
print("teamch", c and c.ClassName, c and #c:GetChildren(), c and c:GetChildren()[1] and c:GetChildren()[1].Name)
c.MessageReceived:Connect(function(m) print("teammsg", m.PrefixText) end)`);
check(said('teamch')[0] === 'TextChannel 1 Ann', `a team's channel holds its players (${said('teamch')[0]})`);
dm.fire(dm.service('TextChatService'), '__Submit', ['/t']); frame(4);
check(dm.chatTarget && dm.chatTarget.props.Name === 'RBXTeamBright red', `/t: the bar's target is the team channel (${dm.chatTarget && dm.chatTarget.props.Name})`);
dm.fire(dm.service('TextChatService'), '__Submit', ['go team']); frame(4);
check(/^<font color="#[0-9A-F]{6}">\[Team\] Ann<\/font>$/.test(said('teammsg')[0] || ''), `a team message, prefixed [Team] in the team colour (${said('teammsg')[0]})`);

// The legacy Chat service.
bubbles.length = 0;
run('legacy', `local Chat = game:GetService("Chat")
Chat.Chatted:Connect(function(part, msg, color) print("lchat", part.Name, msg, color) end)
Chat:Chat(workspace.Guide, "Welcome!", Enum.ChatColor.Red)
Chat:Chat(workspace.Guide, "Plain")
print("filter", Chat:FilterStringAsync("words", game.Players.Ann, game.Players.Bo), Chat:FilterStringForBroadcast("all", game.Players.Ann), pcall(function() return Chat:FilterStringAsync("x", workspace, game.Players.Bo) end))
Chat:RegisterChatCallback(Enum.ChatCallbackType.OnCreatingChatWindow, function(a) return { BubbleChatEnabled = a } end)
print("cb", Chat:InvokeChatCallback(Enum.ChatCallbackType.OnCreatingChatWindow, true).BubbleChatEnabled, pcall(Chat.InvokeChatCallback, Chat, Enum.ChatCallbackType.OnServerReceivingMessage))
Chat:SetBubbleChatSettings({ BubbleDuration = 5, TextSize = 20 })
print("can", Chat:CanUserChatAsync(42), game:GetService("TextChatService"):CanUsersChatAsync(42, 43), pcall(function() return Chat:CanUserChatAsync(999) end))
print("ro", Chat.BubbleChatEnabled, pcall(function() Chat.LoadDefaultChat = false end))`, 8);
check(said('lchat').join('|') === 'Guide Welcome! Enum.ChatColor.Red|Guide Plain Enum.ChatColor.Blue', `Chat:Chat fires Chatted (Blue by default) (${said('lchat').join('|')})`);
check(bubbles.length === 2 && bubbles[0].target === 'Guide' && bubbles[0].color === 'Red' && bubbles[1].text === 'Plain', `and its bubble shows over the part (${JSON.stringify(bubbles.map(b => [b.target, b.text, b.color]))})`);
check(/^words all false .*Player/.test(said('filter')[0] || ''), `the filters return the text; a non-player is refused (${said('filter')[0]})`);
check(/^true false .*no callback/.test(said('cb')[0] || ''), `RegisterChatCallback / InvokeChatCallback; none registered errors (${said('cb')[0]})`);
check(dm.bubbleSettings && dm.bubbleSettings.BubbleDuration === 5 && dm.bubbleSettings.TextSize === 20, 'SetBubbleChatSettings keeps its table for the bubbles');
check(/^true true false .*not in this server/.test(said('can')[0] || ''), `CanUserChatAsync / CanUsersChatAsync (${said('can')[0]})`);
check(/^false false .*read only/.test(said('ro')[0] || ''), `LoadDefaultChat is read-only; BubbleChatEnabled false by default (${said('ro')[0]})`);

// A DateTime crosses to the engine and back (TextChatMessage.Timestamp).
run('dt', `local m = game:GetService("TextChatService").TextChannels.RBXSystem:DisplaySystemMessage("t")
m.Timestamp = DateTime.fromUnixTimestampMillis(1234567)
print("dt", typeof(m.Timestamp), m.Timestamp.UnixTimestampMillis, m.Timestamp == DateTime.fromUnixTimestampMillis(1234567), pcall(function() m.Timestamp = 5 end))`);
check(/^DateTime 1234567 true false/.test(said('dt')[0] || ''), `a DateTime property holds a DateTime (${said('dt')[0]})`);

const unexpected = errs().filter(e => !/callback broke/.test(e));
check(!unexpected.length, `no other script errors (${unexpected.join(' | ')})`);
console.log(fails ? `${fails} FAILED` : 'ALL PASSED');
process.exit(fails ? 1 : 0);
