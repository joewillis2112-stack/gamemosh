// Batch 22's smaller additions (web/datamodel.js; PLAN.md), from Luau, against the creator docs:
// - AnalyticsService: LogJourneyEvent takes its arguments and does nothing visible; GetPlayerSegmentsAsync yields a
//   dictionary with HasData false and every bucket Unknown ("If segment data is unavailable ... HasData = false and all
//   enum fields are set to Unknown"); a non-Player argument is an error.
// - Clouds: the defaults (Color white, Cover 0.5, Density 0.7, Enabled); its enums and WeldConstraintPreserve exist.
// - GeometryService with no solid modelling hooked up (this node VM): its calls are errors, not silent.
import createLuau from '../web/luau.mjs';
import { DataModel, Instance } from '../web/datamodel.js';
import { startLuau } from '../web/luau.js';

const out = [];
const dm = new DataModel();
const vm = await startLuau(createLuau, dm, (s, lvl) => out.push((lvl === 2 ? 'ERR ' : lvl === 1 ? 'WARN ' : '') + s));
const lp = new Instance(dm, 'Player'); lp.props.Name = 'Tester'; dm.setParent(lp, dm.service('Players'));
let t = 0, fails = 0;
const frame = (n = 1) => { for (let i = 0; i < n; i++) { t += 1 / 60; dm.stepClock(1 / 60); dm.flushDeferred(); vm.step(t); vm.flush(); } };
const check = (ok, what) => { console.log((ok ? 'ok   ' : 'FAIL ') + what); if (!ok) fails++; };
const last = tag => out.filter(l => l === tag || l.startsWith(tag + ' ')).map(l => l.slice(tag.length + 1)).pop();
vm.run('t', `
  local A = game:GetService("AnalyticsService")
  local p = game.Players:GetChildren()[1]
  A:LogJourneyEvent(p, "Quest", "Start", "s1", { Level = 2 })
  print("journey", "ok")
  task.spawn(function()
    local s = A:GetPlayerSegmentsAsync(p)
    print("segments", s.HasData, s.ActivePayerStatus, s.WhenUserFirstPlayed, s.PlatformSpenderStatus, s.ExperienceActivationStatus, s.EngagementLevel, s.PlatformActivationStatus, s.UserNewReturningStatus, s.UserAcquisitionSource)
    local ok, e = pcall(function() return A:GetPlayerSegmentsAsync(workspace) end)
    print("segbad", ok, e ~= nil)
  end)
  local c = Instance.new("Clouds")
  print("clouds", c.Color == Color3.new(1, 1, 1), c.Cover, math.round(c.Density * 100) / 100, c.Enabled)
  print("enums", Enum.WeldConstraintPreserve.Touching.Value, Enum.UserAcquisitionSource.Other.Value)
  local GS = game:GetService("GeometryService")
  local part = Instance.new("Part")
  local ok, e = pcall(function() return GS:UnionAsync(part, {}) end)
  print("nogeo", ok, e)
`);
frame(4);
check(last('journey') === 'ok', 'LogJourneyEvent takes its five arguments');
check(last('segments') === 'false Enum.ActivePayerStatus.Unknown Enum.WhenUserFirstPlayed.Unknown Enum.PlayerPlatformSpenderStatus.Unknown Enum.ExperienceActivationStatus.Unknown Enum.EngagementLevel.Unknown Enum.PlayerPlatformActivationStatus.Unknown Enum.UserNewReturningStatus.Unknown Enum.UserAcquisitionSource.Unknown', `GetPlayerSegmentsAsync: HasData false, every bucket Unknown (${last('segments')})`);
check(last('segbad') === 'false true', `GetPlayerSegmentsAsync(not a Player): an error (${last('segbad')})`);
check(last('clouds') === 'true 0.5 0.7 true', `Clouds' defaults (${last('clouds')})`);
check(last('enums') === '2 10', `Enum.WeldConstraintPreserve and the segment enums (${last('enums')})`);
check(/^false .*not available/.test(last('nogeo') || ''), `GeometryService without solid modelling: an error (${last('nogeo')})`);
check(!out.some(l => l.startsWith('ERR')), `no script errors (${out.filter(l => l.startsWith('ERR')).join(' | ')})`);
console.log(fails ? `FAIL (${fails})` : 'PASS');
process.exit(fails ? 1 : 0);
