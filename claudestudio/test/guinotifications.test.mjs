// GuiService:SendNotification and DismissNotification (luau/lib_callbacks.h, web/datamodel.js __Notify; the card is
// runtime/notifications.js, standing in here as the page's hooks), from Luau, against classes/GuiService.yaml:
// - the card gets Title, Text, Icon and the buttons (Primary unless Secondary); the id is a string;
// - OnDisplay when it shows, a button's OnActivated (OnActivate too) when pressed, OnDismiss when it goes;
// - DismissNotification ends it (true), and false for an id it doesn't know; "" with no page to show it;
// - bad arguments are errors; Get/SetGameplayPausedNotificationEnabled.
import createLuau from '../web/luau.mjs';
import { DataModel } from '../web/datamodel.js';
import { startLuau } from '../web/luau.js';

const out = [];
const dm = new DataModel();
const cards = [];
dm.hooks.notify = n => cards.push(n);
const vm = await startLuau(createLuau, dm, (s, lvl) => out.push((lvl === 2 ? 'ERR ' : lvl === 1 ? 'WARN ' : '') + s));
const gs = dm.service('GuiService');
dm.hooks.dismissNotification = key => { const c = cards.find(n => n.key === key && !n.gone); if (!c) return false; c.gone = true; dm.fire(gs, '__GuiNotification', [key, 'Dismiss', 0]); return true; };
let t = 0, fails = 0;
const frame = (n = 1) => { for (let i = 0; i < n; i++) { t += 1 / 60; dm.stepClock(1 / 60); dm.flushDeferred(); vm.step(t); vm.flush(); } };
const check = (ok, what) => { console.log((ok ? 'ok   ' : 'FAIL ') + what); if (!ok) fails++; };
const said = tag => out.filter(l => l === tag || l.startsWith(tag + ' ')).map(l => l.slice(tag.length + 1));
const last = tag => said(tag).pop();
const errs = () => out.filter(l => l.startsWith('ERR '));
const run = (name, src, n = 3) => { vm.run(name, src); frame(n); };

run('send', `local G = game:GetService("GuiService")
_G.id = G:SendNotification({ Title = "Hello", Text = "A message", Icon = "assets/ui/x.png",
  Buttons = { { Text = "Accept", ButtonType = Enum.NotificationButtonType.Primary, OnActivated = function() print("act", "Accept") end },
    { Text = "Later", ButtonType = Enum.NotificationButtonType.Secondary, OnActivate = function() print("act", "Later") end } },
  OnDisplay = function() print("shown") end, OnDismiss = function() print("dismissed", 1) end })
print("id", typeof(_G.id), #_G.id > 0)`);
const c = cards[0] || {};
check(last('id') === 'string true' && typeof c.key === 'string' && c.source === 'GuiService', `SendNotification returns a string id (${last('id')})`);
check(c.title === 'Hello' && c.text === 'A message' && c.icon === 'assets/ui/x.png' && JSON.stringify(c.buttons) === '[{"text":"Accept","primary":true},{"text":"Later","primary":false}]', `the card: title, text, icon, Accept (primary) and Later (secondary) (${JSON.stringify(c)})`);
check(!said('shown').length, 'OnDisplay waits for it to show');
dm.fire(gs, '__GuiNotification', [c.key, 'Display', 0]); frame(2);
check(said('shown').length === 1, 'shown: OnDisplay');
dm.fire(gs, '__GuiNotification', [c.key, 'Button', 2]); dm.fire(gs, '__GuiNotification', [c.key, 'Dismiss', 0]); frame(2);
check(said('act').join() === 'Later' && said('dismissed').length === 1, `a press on Later: its OnActivate (the reference's other spelling), then OnDismiss (${said('act')}; ${said('dismissed').length})`);
dm.fire(gs, '__GuiNotification', [c.key, 'Dismiss', 0]); frame(2);
check(said('dismissed').length === 1, 'once gone, nothing more runs');

run('dismiss', `local G = game:GetService("GuiService")
local id = G:SendNotification({ Title = "T", Text = "x", OnDismiss = function() print("dismissed", 2) end })
print("dis", G:DismissNotification(id), G:DismissNotification(id), G:DismissNotification("nope"))`);
check(last('dis') === 'true false false' && last('dismissed') === '2', `DismissNotification: true, then false; OnDismiss ran (${last('dis')}; ${last('dismissed')})`);

run('bad', `local G = game:GetService("GuiService")
print("b1", pcall(function() G:SendNotification("hi") end))
print("b2", pcall(function() G:SendNotification({ Title = "T", Text = "x", OnDisplay = 5 }) end))
print("b3", pcall(function() G:SendNotification({ Title = "T", Text = "x", Buttons = { { Text = "A", OnActivated = "no" } } }) end))
print("paused", G:GetGameplayPausedNotificationEnabled()) G:SetGameplayPausedNotificationEnabled(false) print("paused", G:GetGameplayPausedNotificationEnabled())`);
check(/^false.*must be a table/.test(last('b1') || '') && /^false.*OnDisplay must be a function/.test(last('b2') || '') && /^false.*OnActivated must be a function/.test(last('b3') || ''), `bad arguments are errors (${said('b1')} | ${said('b2')} | ${said('b3')})`);
check(said('paused').join() === 'true,false', `Get/SetGameplayPausedNotificationEnabled (${said('paused')})`);

delete dm.hooks.notify;
run('nopage', `print("np", game:GetService("GuiService"):SendNotification({ Title = "T", Text = "x" }) == "")`);
check(last('np') === 'true', 'no page to show it: ""');
check(!errs().length, `no script errors (${errs().join(' | ')})`);
console.log(fails ? `${fails} FAILED` : 'PASS');
process.exit(fails ? 1 : 0);
