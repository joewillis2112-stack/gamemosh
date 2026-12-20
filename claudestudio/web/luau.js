// Boots the Luau VM (luau.mjs, built by luau/build.sh) against a DataModel.
import { makeHost, isA } from './datamodel.js';

// runScripts false: Script instances don't start (the editor's edit mode, as in Studio).
export async function startLuau(createLuau, dm, log = console.log, { runScripts = true } = {}) {
  const host = makeHost(dm, log);
  dm.output = (s, level = 0) => log(String(s), level); // (the engine's own lines in the game's Output: a failed preload's warning)
  const Module = await createLuau({ studio: host, print: s => log(s, 0), printErr: s => log(s, 2) });
  // Deferred events, as Roblox's default SignalBehavior: firing queues the
  // handler, and the queue runs when the current script yields or ends.
  const queue = [];
  dm.onFire = (ref, args, id) => queue.push([ref, args, id]);
  // task.defer's threads join the same queue (luau/binding.cpp task_defer): Roblox runs deferred events and deferred
  // threads in one order.
  host.deferThread = id => queue.push([0, null, 0, id]);
  // Script instances run where Roblox runs them (one local session plays both
  // sides): a Script under Workspace or ServerScriptService; a LocalScript
  // under a PlayerGui, Backpack, PlayerScripts, ReplicatedFirst or a player's Character. Each
  // starts once, at the next resumption point (Roblox defers script starts too).
  // A Script's RunContext (BaseScript.yaml, enums/RunContext.yaml): Legacy, the rule above; Server or Client, "regardless
  // of container placement" (ReplicatedStorage.yaml: they run there too), anywhere in the game but ServerStorage
  // (ServerStorage.yaml: "Scripts will not run") and, OURS, the templates StarterGui, StarterPack and StarterPlayer (their
  // copies run); a Client one not where clients can't see (ServerScriptService); Plugin: never (no plugins in a game).
  // LocalScripts are always Legacy ("Only available for Scripts").
  const starting = [];
  let runs = 0; // each run of a script has its own number (luau/binding.cpp cs_stop)
  const NEVER = new Set(['ServerStorage', 'StarterGui', 'StarterPack', 'StarterPlayer']);
  const contextOf = s => s.ClassName === 'Script' ? String(s.props.RunContext && s.props.RunContext.name || s.props.RunContext || 'Legacy') : 'Legacy';
  const runsHere = s => {
    const ctx = contextOf(s);
    if (ctx === 'Plugin') return false;
    if (ctx !== 'Legacy') {
      let top = s;
      for (let a = s.parent; a; a = a.parent) { if (NEVER.has(a.ClassName) || (ctx === 'Client' && a.ClassName === 'ServerScriptService')) return false; top = a; }
      return top === dm.game;
    }
    const local = s.ClassName === 'LocalScript';
    for (let a = s.parent; a; a = a.parent) {
      if (!local && (a === dm.workspace || a.ClassName === 'ServerScriptService')) return true;
      if (local && ['PlayerGui', 'Backpack', 'PlayerScripts', 'ReplicatedFirst'].includes(a.ClassName)) return true; // (ReplicatedFirst's run first: before the game has loaded)
      if (local && a.ClassName === 'Model' && a.parent === dm.workspace && dm.service('Players').children.some(p => p.props.Character === a)) return true;
    }
    return false;
  };
  const consider = inst => {
    const visit = i => {
      if ((i.ClassName === 'Script' || i.ClassName === 'LocalScript') && !i.started && i.props.Enabled && runsHere(i)) { i.started = true; starting.push(i); }
      i.children.forEach(visit);
    };
    visit(inst);
  };
  // A run stops when its script is disabled, destroyed (or an ancestor is) or given another RunContext (BaseScript.yaml,
  // Script.yaml): its waiting threads never resume and its connections end (luau/binding.cpp cs_stop); enabling it again
  // starts a fresh run, as does the new RunContext where it runs.
  const stop = sc => {
    sc.started = false;
    if (!sc.run) return;
    const run = sc.run; sc.run = 0;
    Module._cs_stop(run);
    for (const [id, c] of dm.conns) if (c.ref > 0 && Module._cs_run_of(c.ref) === run) { dm.disconnect(id); pendingRelease.push(c.ref); }
  };
  if (runScripts) dm.watch((inst, key) => {
    if ((key === 'Parent' && inst.parent) || (key === 'Enabled' && inst.props.Enabled)) consider(inst);
    else if (key === 'Enabled' && inst.started) stop(inst);
    else if (key === 'RunContext' && inst.started) { stop(inst); consider(inst); }
  });
  if (runScripts) dm.onDestroy = inst => { if (inst.started) stop(inst); };
  const startScripts = () => {
    while (starting.length) {
      const sc = starting.shift();
      if (sc.destroyed || !sc.props.Enabled || !runsHere(sc)) { sc.started = false; continue; }
      // Chunk name '=' + the script's full name: errors read "ServerScriptService.Broken:3: ...", as in Roblox.
      const full = []; for (let i = sc; i && i.parent; i = i.parent) full.unshift(i.props.Name);
      sc.run = ++runs; // (before it starts: its first lines may stop it)
      if (withString('=' + full.join('.'), n => withString(sc.props.Source, src => Module._cs_run(n, src, sc.handle, sc.run))) < 0) sc.run = 0;
    }
  };
  const flush = () => {
    startScripts();
    for (let n = 0; queue.length && n < 10000; n++) {
      const [ref, args, id, deferred] = queue.shift();
      if (deferred) { Module._cs_run_deferred(deferred); startScripts(); continue; }
      if (id && !dm.conns.has(id)) continue; // disconnected (or its instance destroyed) since it was queued
      host.ret = [];
      args.forEach(a => host.put(host.ret, a));
      // 1: the handler's script run has stopped; it didn't run, and its connection ends.
      if (Module._cs_fire(ref, args.length) && id && dm.conns.has(id)) { dm.disconnect(id); pendingRelease.push(ref); }
      startScripts();
    }
  };
  Module._cs_init();
  // Handlers of destroyed instances: release their Luau refs (once nothing queued can still call them).
  dm.onRelease = refs => { pendingRelease.push(...refs); };
  dm.onForget = h => Module._cs_forget(h); // a destroyed instance's callback functions (luau/lib_callbacks.h)
  const pendingRelease = [];
  const release = () => { if (!queue.length) while (pendingRelease.length) Module._cs_unref(pendingRelease.pop()); };
  const withString = (s, f) => { const p = Module.stringToNewUTF8(s); try { return f(p); } finally { Module._free(p); } };
  return {
    /** Syntax check without running: null, or { line, message } from Luau's compiler. */
    check(source) { const m = /^:?(\d+): ?([\s\S]*)$/.exec(withString(source, s => Module.UTF8ToString(Module._cs_check(s)))); return m ? { line: +m[1], message: m[2] } : null; },
    run(name, source, script = null) { const r = withString(name, n => withString(source, s => Module._cs_run(n, s, script ? script.handle : 0, 0))); flush(); return r; },
    step(t) { flush(); Module._cs_step(t); flush(); release(); },
    flush,
    waiting() { return Module._cs_waiting(); },
    /** Studio's Script Timeout: seconds a resumption may run without yielding (default 10; 0: none). */
    scriptTimeout(seconds) { Module._cs_set_timeout(seconds); },
  };
}
