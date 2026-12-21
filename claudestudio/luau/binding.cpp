// Claude Studio's script host: Luau (MIT) compiled to WebAssembly.
//
// The Instance tree lives in JavaScript, next to the renderer and physics.
// Luau holds handles to it: an Instance is a userdata wrapping an int
// handle, and every property read, write and method call goes to JS through
// the js_* imports below. Vector3 is Luau's native vector type. Scripts run
// as coroutines; task.wait yields and JS resumes them from cs_step.
#include "lua.h"
#include "lualib.h"
#include "luacode.h"

#include <emscripten.h>
#include <cctype>
#include <cmath>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <string>
#include <unordered_set>
#include <vector>

// ------------------------------------------------------------------ JS side
// Values cross as (tag, number, string, x, y, z, handle). Tags:
enum Tag { T_NIL = 0, T_BOOL = 1, T_NUM = 2, T_STR = 3, T_VEC = 4, T_INST = 5, T_METHOD = 6, T_SIGNAL = 7, T_ERR = 8, T_LIST = 9, T_COLOR = 10, T_ENUM = 11, T_CFRAME = 12, T_DICT = 13, T_TWEENINFO = 14, T_UDIM = 15, T_UDIM2 = 16, T_VEC2 = 17, T_NUMRANGE = 18, T_NUMSEQ = 19, T_COLORSEQ = 20, T_BRICKCOLOR = 21, T_FONT = 22, T_FN = 23, T_PHYSPROPS = 24, T_RECT = 25, T_DATETIME = 26, T_RAY = 27, T_CONTENT = 28, T_BUFFER = 29, T_AXES = 30, T_FACES = 31, T_HANDLE = 32 };

EM_JS(int, js_new, (const char* cls), { return Module.studio.newInstance(UTF8ToString(cls)); });
EM_JS(int, js_index, (int h, const char* key), { return Module.studio.index(h, UTF8ToString(key)); });
EM_JS(void, js_newindex, (int h, const char* key), { Module.studio.newindex(h, UTF8ToString(key)); });
EM_JS(int, js_call, (int h, const char* method), { return Module.studio.call(h, UTF8ToString(method)); });
EM_JS(int, js_connect, (int h, const char* ev, int ref), { return Module.studio.connect(h, UTF8ToString(ev), ref); });
EM_JS(void, js_disconnect, (int id), { Module.studio.disconnect(id); });
// A method can ask to suspend the calling script until an event fires
// (async engine calls: loading a mesh). The event's args become the results.
EM_JS(int, js_yield_h, (), { const y = Module.studio.yieldOn; return y ? y.h : 0; });
EM_JS(char*, js_yield_ev, (), { const y = Module.studio.yieldOn; Module.studio.yieldOn = null; return stringToNewUTF8(y.ev); });
EM_JS(int, js_connected, (int id), { return Module.studio.connected(id); });
EM_JS(void, js_print, (const char* s, int level), { Module.studio.print(UTF8ToString(s), level); });
// A script's uncaught error: its message, the traceback and the script (ScriptContext.Error; web/datamodel.js scriptError).
EM_JS(void, js_script_error, (const char* msg, const char* trace, int script), { if (Module.studio.scriptError) Module.studio.scriptError(UTF8ToString(msg), UTF8ToString(trace), script); else Module.studio.print(UTF8ToString(msg) + "\n" + UTF8ToString(trace), 2); });
EM_JS(int, js_global, (const char* name), { return Module.studio.global(UTF8ToString(name)); });
// The value channel: JS fills `ret` (results of index/call), C fills `args`.
EM_JS(int, js_ret_count, (), { return Module.studio.ret.length; });
EM_JS(int, js_ret_tag, (int i), { return Module.studio.ret[i].t; });
EM_JS(double, js_ret_num, (int i), { return Module.studio.ret[i].n; });
EM_JS(double, js_ret_vec, (int i, int k), { return Module.studio.ret[i].v[k]; });
EM_JS(char*, js_ret_str, (int i), { return stringToNewUTF8(Module.studio.ret[i].s); });
EM_JS(void, js_args_clear, (), { Module.studio.args = []; });
EM_JS(void, js_defer, (int id), { if (Module.studio.deferThread) Module.studio.deferThread(id); }); // (task.defer: web/luau.js's queue)
// Enums: does Enum.<type> exist; the value of Enum.<type>.<name> (or -2147483648);
// Enum.<type>:GetEnumItems() into the ret channel (returns the count).
EM_JS(int, js_enum_type, (const char* type), { return Module.studio.enumType(UTF8ToString(type)) ? 1 : 0; });
EM_JS(int, js_enum_value, (const char* type, const char* name), { const v = Module.studio.enumValue(UTF8ToString(type), UTF8ToString(name)); return v === null ? -2147483648 : v; });
EM_JS(int, js_enum_items, (const char* type), { return Module.studio.enumItems(UTF8ToString(type)); });
EM_JS(void, js_arg, (int t, double n, const char* s, double x, double y, double z), {
    Module.studio.args.push({ t: t, n: n, s: s ? UTF8ToString(s) : null, v: [x, y, z] });
});
// A Ray: its Origin and Direction.
EM_JS(void, js_arg_ray, (double ox, double oy, double oz, double dx, double dy, double dz), {
    Module.studio.args.push({ t: 27, v: [ox, oy, oz, dx, dy, dz] });
});
// A buffer: a copy of its bytes (web/datamodel.js BufferV); and one coming back: its length, then its bytes copied in.
EM_JS(void, js_arg_buf, (const void* p, int len), {
    Module.studio.args.push({ t: 29, b: HEAPU8.slice(p, p + len) });
});
EM_JS(int, js_ret_buf_len, (int i), { return Module.studio.ret[i].b.length; });
EM_JS(void, js_ret_buf_copy, (int i, void* p), { HEAPU8.set(Module.studio.ret[i].b, p); });
// A CFrame: 12 floats at `m` (x, y, z, then the rotation's rows).
EM_JS(void, js_arg_cf, (const float* m), {
    Module.studio.args.push({ t: 12, v: Array.from(HEAPF32.subarray(m >> 2, (m >> 2) + 12)) });
});

// ------------------------------------------------------------------ state
static lua_State* L0;
static double now_s = 0;
struct Waiter { int thread_ref; double wake; double since; int nargs = 0; int legacy = 0; double called = 0; }; // legacy: 1 the global wait, 2 spawn's or delay's function
static std::vector<Waiter> waiters;
struct Deferred { int id; int thread_ref; int nargs; };
static std::vector<Deferred> deferq; // task.defer's, until the engine's queue reaches them (cs_run_deferred)
static int next_defer_id = 1;

static const char* INST_MT = "Instance";
static const char* SIGNAL_MT = "RBXScriptSignal";
static const char* CONN_MT = "RBXScriptConnection";
static const char* COLOR_MT = "Color3";
static const char* ENUMITEM_MT = "EnumItem";
static const char* ENUM_MT = "Enum";
static int enum_cache_ref; // "Type.Name" -> EnumItem userdata, so == is identity
static int enum_types_ref; // "Type" -> its Enum table (the sandbox makes Enum itself read-only)
static int inst_cache_ref; // registry table: handle -> userdata (weak values)
static int waitforchild_ref; // Instance:WaitForChild, written in Luau (it yields)
static int raycast_ref;      // WorldRoot:Raycast, written in Luau (lib_raycast.h)
static int vp2ray_ref, sp2ray_ref; // Camera:ViewportPointToRay / ScreenPointToRay (lib_raycast.h)
static int unitray_ref;            // Mouse.UnitRay (lib_raycast.h)
static int getwaypoints_ref;  // Path:GetWaypoints (lib_raycast.h: PathWaypoints are written in Luau)
static int raycast_lib_ref;  // lib_raycast.h's table
// Script runs (BaseScript.Enabled / Disabled / RunContext; Script.yaml: "the thread will be stopped if the script or one of
// its ancestors is destroyed"). Each run of a script has its own environment (luaL_sandboxthread); runs_ref maps that
// table to the run's number (weak keys). A thread belongs to the run of its globals table, a handler to the run of its
// function's environment (cs_fire gives a handler's thread its function's environment, so what it starts belongs there
// too). A stopped run's yielded threads never resume and its handlers don't run ("drops its references to the script's
// thread"); a thread running when its run stops goes on until it next yields or returns. Modules' and the engine's own
// threads belong to no run.
static int runs_ref;
static std::unordered_set<int> dead_runs;
static int callbacks_ref;     // lib_callbacks.h: callback members (OnInvoke...) and Invoke, InvokeServer, InvokeClient

struct Signal { int h; char ev[56]; };

#include "cframe.h"
#include "gui_types.h"
#include "lib_raycast.h"
#include "lib_callbacks.h"
#include "lib_chat.h"
#include "lib_serialize.h"
#include "lib_test.h"

// TweenInfo: immutable, as Roblox's. Enum fields are kept by name.
static const char* TWEENINFO_MT = "TweenInfo";
struct TI { double time, delay; int repeat, reverses; char style[16], dir[8]; };
static TI* to_ti(lua_State* L, int idx) {
    if (lua_type(L, idx) != LUA_TUSERDATA || !lua_getmetatable(L, idx)) return nullptr;
    luaL_getmetatable(L, TWEENINFO_MT);
    bool ok = lua_rawequal(L, -1, -2);
    lua_pop(L, 2);
    return ok ? (TI*)lua_touserdata(L, idx) : nullptr;
}
static void push_ti(lua_State* L, double time, const char* style, const char* dir, int repeat, int reverses, double delay) {
    TI* t = (TI*)lua_newuserdata(L, sizeof(TI));
    t->time = time; t->delay = delay; t->repeat = repeat; t->reverses = reverses;
    strncpy(t->style, style, sizeof t->style - 1); t->style[sizeof t->style - 1] = 0;
    strncpy(t->dir, dir, sizeof t->dir - 1); t->dir[sizeof t->dir - 1] = 0;
    luaL_getmetatable(L, TWEENINFO_MT);
    lua_setmetatable(L, -2);
}


// ------------------------------------------------------------------ marshalling
static void push_instance(lua_State* L, int h) {
    if (h <= 0) { lua_pushnil(L); return; }
    lua_getref(L, inst_cache_ref);
    lua_pushinteger(L, h);
    lua_rawget(L, -2);
    if (!lua_isnil(L, -1)) { lua_remove(L, -2); return; }
    lua_pop(L, 1);
    int* u = (int*)lua_newuserdata(L, sizeof(int));
    *u = h;
    luaL_getmetatable(L, INST_MT);
    lua_setmetatable(L, -2);
    lua_pushinteger(L, h);
    lua_pushvalue(L, -2);
    lua_rawset(L, -4);
    lua_remove(L, -2);
}

static int check_instance(lua_State* L, int idx) {
    int* u = (int*)luaL_checkudata(L, idx, INST_MT);
    return *u;
}

// Color3: an immutable userdata of three floats (0..1 nominal, not clamped, as in Roblox).
struct Color { float r, g, b; };
static void push_color(lua_State* L, double r, double g, double b) {
    Color* c = (Color*)lua_newuserdata(L, sizeof(Color));
    c->r = (float)r; c->g = (float)g; c->b = (float)b;
    luaL_getmetatable(L, COLOR_MT);
    lua_setmetatable(L, -2);
}
static Color* to_color(lua_State* L, int idx) {
    if (lua_type(L, idx) != LUA_TUSERDATA || !lua_getmetatable(L, idx)) return nullptr;
    luaL_getmetatable(L, COLOR_MT);
    bool ok = lua_rawequal(L, -1, -2);
    lua_pop(L, 2);
    return ok ? (Color*)lua_touserdata(L, idx) : nullptr;
}
static Color* check_color(lua_State* L, int idx) {
    Color* c = to_color(L, idx);
    if (!c) luaL_typeerror(L, idx, "Color3");
    return c;
}
#include "seq_types.h"

// EnumItem: one per "Type.Name", cached, immutable.
struct EnumItem { int value; char type[40]; char name[56]; };
static void push_enum_type(lua_State* L, const char* type);
static void push_enum(lua_State* L, const char* type, const char* name, int value) {
    std::string key = std::string(type) + "." + name;
    lua_getref(L, enum_cache_ref);
    lua_getfield(L, -1, key.c_str());
    if (!lua_isnil(L, -1)) { lua_remove(L, -2); return; }
    lua_pop(L, 1);
    EnumItem* e = (EnumItem*)lua_newuserdata(L, sizeof(EnumItem));
    e->value = value;
    strncpy(e->type, type, sizeof(e->type) - 1); e->type[sizeof(e->type) - 1] = 0;
    strncpy(e->name, name, sizeof(e->name) - 1); e->name[sizeof(e->name) - 1] = 0;
    luaL_getmetatable(L, ENUMITEM_MT);
    lua_setmetatable(L, -2);
    lua_pushvalue(L, -1);
    lua_setfield(L, -3, key.c_str());
    lua_remove(L, -2);
}
static EnumItem* to_enum(lua_State* L, int idx) {
    if (lua_type(L, idx) != LUA_TUSERDATA || !lua_getmetatable(L, idx)) return nullptr;
    luaL_getmetatable(L, ENUMITEM_MT);
    bool ok = lua_rawequal(L, -1, -2);
    lua_pop(L, 2);
    return ok ? (EnumItem*)lua_touserdata(L, idx) : nullptr;
}
#include "more_types.h"
#include "time_types.h"
#include "int16_types.h"

static int to_instance(lua_State* L, int idx) {
    if (lua_type(L, idx) != LUA_TUSERDATA) return 0;
    if (!lua_getmetatable(L, idx)) return 0;
    luaL_getmetatable(L, INST_MT);
    bool ok = lua_rawequal(L, -1, -2);
    lua_pop(L, 2);
    return ok ? *(int*)lua_touserdata(L, idx) : 0;
}

// Send stack value idx to JS as one arg.
// Tables being sent, outermost first: a table met again inside itself is a cycle. Cleared at every top-level send, so
// an error part-way (which unwinds past the pops) can't leave it stale.
static std::vector<const void*> sending;
static void send_arg(lua_State* L, int idx, int depth = 0) {
    if (depth == 0) sending.clear();
    switch (lua_type(L, idx)) {
    case LUA_TNIL: js_arg(T_NIL, 0, nullptr, 0, 0, 0); break;
    case LUA_TBOOLEAN: js_arg(T_BOOL, lua_toboolean(L, idx), nullptr, 0, 0, 0); break;
    case LUA_TNUMBER: js_arg(T_NUM, lua_tonumber(L, idx), nullptr, 0, 0, 0); break;
    case LUA_TSTRING: js_arg(T_STR, 0, lua_tostring(L, idx), 0, 0, 0); break;
    case LUA_TVECTOR: { const float* v = lua_tovector(L, idx); js_arg(T_VEC, 0, nullptr, v[0], v[1], v[2]); break; }
    case LUA_TBUFFER: { size_t len = 0; void* p = lua_tobuffer(L, idx, &len); js_arg_buf(p, (int)len); break; }
    case LUA_TUSERDATA: {
        int h = to_instance(L, idx);
        if (h) { js_arg(T_INST, h, nullptr, 0, 0, 0); break; }
        if (Color* c = to_color(L, idx)) { js_arg(T_COLOR, 0, nullptr, c->r, c->g, c->b); break; }
        if (CF* c = to_cf(L, idx)) { js_arg_cf(c->m); break; }
        if (UD* u = to_ud<UD>(L, idx, UDIM_MT)) { js_arg(T_UDIM, 0, nullptr, u->s, u->o, 0); break; }
        if (UD2* u = to_ud<UD2>(L, idx, UDIM2_MT)) { js_arg(T_UDIM2, u->x.s, nullptr, u->x.o, u->y.s, u->y.o); break; }
        if (V2* v = to_ud<V2>(L, idx, VEC2_MT)) { js_arg(T_VEC2, 0, nullptr, v->x, v->y, 0); break; }
        if (NR* r = to_ud<NR>(L, idx, NUMRANGE_MT)) { js_arg(T_NUMRANGE, r->min, nullptr, r->max, 0, 0); break; }
        if (NSeq* q = to_ud<NSeq>(L, idx, NUMSEQ_MT)) { js_arg(T_NUMSEQ, q->n, numseq_str(q).c_str(), 0, 0, 0); break; }
        if (CSeq* q = to_ud<CSeq>(L, idx, COLORSEQ_MT)) { js_arg(T_COLORSEQ, q->n, colorseq_str(q).c_str(), 0, 0, 0); break; }
        if (BC* c = to_bc(L, idx)) { js_arg(T_BRICKCOLOR, BRICKCOLORS[c->i].number, nullptr, 0, 0, 0); break; }
        if (FontV* f = to_font(L, idx)) { js_arg(T_FONT, f->weight, f->family, f->style, 0, 0); break; }
        if (RectV* q = to_ud<RectV>(L, idx, RECT_MT)) { js_arg(T_RECT, q->x0, nullptr, q->y0, q->x1, q->y1); break; }
        if (DT* d = to_ud<DT>(L, idx, DATETIME_MT)) { js_arg(T_DATETIME, d->ms, nullptr, 0, 0, 0); break; }
        // Axes and Faces cross as bitmasks: X 1, Y 2, Z 4; the faces in NormalId order (Right 1, Top 2, Back 4, Left 8,
        // Bottom 16, Front 32).
        if (AxesV* a = to_ud<AxesV>(L, idx, AXES_MT)) { js_arg(T_AXES, (a->x ? 1 : 0) | (a->y ? 2 : 0) | (a->z ? 4 : 0), nullptr, 0, 0, 0); break; }
        if (FacesV* f = to_ud<FacesV>(L, idx, FACES_MT)) { int m = 0; for (int k = 0; k < 6; k++) if (f->f[k]) m |= 1 << k; js_arg(T_FACES, m, nullptr, 0, 0, 0); break; }
        if (PhysProps* p = to_ud<PhysProps>(L, idx, PHYSPROPS_MT)) { std::string k = fmt_num(p->ew) + "," + fmt_num(p->aa); js_arg(T_PHYSPROPS, p->d, k.c_str(), p->f, p->e, p->fw); break; }
        if (TI* t = to_ti(L, idx)) { std::string k = std::string(t->style) + "," + t->dir; js_arg(T_TWEENINFO, t->time, k.c_str(), t->repeat, t->reverses, t->delay); break; }
        if (EnumItem* e = to_enum(L, idx)) { std::string k = std::string(e->type) + "." + e->name; js_arg(T_ENUM, e->value, k.c_str(), 0, 0, 0); break; }
        luaL_error(L, "can't pass a %s to the engine", luaL_typename(L, idx));
    }
    case LUA_TTABLE: {
        // A Ray (a table typed by its metatable, lib_raycast.h): its Origin and Direction.
        if (lua_getmetatable(L, idx)) {
            lua_getfield(L, -1, "__type");
            bool ray = lua_type(L, -1) == LUA_TSTRING && !strcmp(lua_tostring(L, -1), "Ray");
            bool content = lua_type(L, -1) == LUA_TSTRING && !strcmp(lua_tostring(L, -1), "Content");
            bool handle = lua_type(L, -1) == LUA_TSTRING && !strcmp(lua_tostring(L, -1), "InstanceHandle");
            lua_pop(L, 2);
            if (handle) { // its target's handle, 0 for an empty one (lib_raycast.h InstanceHandle)
                int t = idx < 0 ? lua_gettop(L) + idx + 1 : idx;
                lua_getfield(L, t, "__studioTarget");
                js_arg(T_HANDLE, lua_isnil(L, -1) ? 0 : to_instance(L, -1), nullptr, 0, 0, 0);
                lua_pop(L, 1);
                break;
            }
            if (content) { // its Uri (kind 1) or Object (kind 2), or none (0)
                int t = idx < 0 ? lua_gettop(L) + idx + 1 : idx;
                lua_getfield(L, t, "Uri"); lua_getfield(L, t, "Object");
                int h = lua_isnil(L, -1) ? 0 : to_instance(L, -1);
                if (lua_isstring(L, -2)) js_arg(T_CONTENT, 0, lua_tostring(L, -2), 1, 0, 0);
                else if (h) js_arg(T_CONTENT, h, nullptr, 2, 0, 0);
                else js_arg(T_CONTENT, 0, nullptr, 0, 0, 0);
                lua_pop(L, 2);
                break;
            }
            if (ray) {
                int t = idx < 0 ? lua_gettop(L) + idx + 1 : idx;
                lua_getfield(L, t, "Origin"); lua_getfield(L, t, "Direction");
                const float* o = lua_tovector(L, -2); const float* d = lua_tovector(L, -1);
                if (o && d) js_arg_ray(o[0], o[1], o[2], d[0], d[1], d[2]); else js_arg(T_NIL, 0, nullptr, 0, 0, 0);
                lua_pop(L, 2);
                break;
            }
        }
        // A table: {T_DICT, n} then its n key/value pairs, each sent the same way.
        if (depth > 64) luaL_error(L, "table nested too deeply to pass to the engine");
        const void* me = lua_topointer(L, idx);
        for (const void* q : sending) if (q == me) luaL_error(L, "Tables cannot be cyclic");
        int t = idx < 0 ? lua_gettop(L) + idx + 1 : idx, n = 0;
        lua_pushnil(L);
        while (lua_next(L, t)) { n++; lua_pop(L, 1); }
        js_arg(T_DICT, n, nullptr, 0, 0, 0);
        sending.push_back(me);
        lua_pushnil(L);
        while (lua_next(L, t)) { send_arg(L, -2, depth + 1); send_arg(L, -1, depth + 1); lua_pop(L, 1); }
        sending.pop_back();
        break;
    }
    case LUA_TFUNCTION: js_arg(T_FN, 0, nullptr, 0, 0, 0); break; // (a marker: functions don't cross; it arrives as nil)
    default: luaL_error(L, "can't pass a %s to the engine", luaL_typename(L, idx));
    }
}

static int method_call(lua_State* L);

// Push JS result at cursor i onto the Luau stack and return the next cursor.
// Results are flattened: a list is {T_LIST, n} followed by its n items.
// `self` and `key` give context for methods and signals.
static int push_ret(lua_State* L, int i, int self, const char* key) {
    switch (js_ret_tag(i)) {
    case T_LIST: {
        int n = (int)js_ret_num(i);
        lua_createtable(L, n, 0);
        int j = i + 1;
        for (int k = 1; k <= n; k++) {
            j = push_ret(L, j, 0, "");
            lua_rawseti(L, -2, k);
        }
        return j;
    }
    case T_DICT: {
        // A table from the engine: {T_DICT, n} then its n key/value pairs (a copied table: an event's arguments).
        int n = (int)js_ret_num(i);
        lua_createtable(L, 0, n);
        int j = i + 1;
        for (int k = 0; k < n; k++) {
            j = push_ret(L, j, 0, "");
            j = push_ret(L, j, 0, "");
            if (lua_isnil(L, -2)) lua_pop(L, 2); else lua_rawset(L, -3);
        }
        return j;
    }
    case T_NIL: lua_pushnil(L); break;
    case T_BOOL: lua_pushboolean(L, js_ret_num(i) != 0); break;
    case T_NUM: lua_pushnumber(L, js_ret_num(i)); break;
    case T_STR: { char* s = js_ret_str(i); lua_pushstring(L, s); free(s); break; }
    case T_VEC: lua_pushvector(L, (float)js_ret_vec(i, 0), (float)js_ret_vec(i, 1), (float)js_ret_vec(i, 2)); break;
    case T_INST: push_instance(L, (int)js_ret_num(i)); break;
    case T_COLOR: push_color(L, js_ret_vec(i, 0), js_ret_vec(i, 1), js_ret_vec(i, 2)); break;
    case T_CFRAME: { double m[12]; for (int k = 0; k < 12; k++) m[k] = js_ret_vec(i, k); push_cf(L, m); break; }
    case T_UDIM: push_udim(L, js_ret_vec(i, 0), js_ret_vec(i, 1)); break;
    case T_UDIM2: push_udim2(L, js_ret_num(i), js_ret_vec(i, 0), js_ret_vec(i, 1), js_ret_vec(i, 2)); break;
    case T_VEC2: push_vec2(L, js_ret_vec(i, 0), js_ret_vec(i, 1)); break;
    case T_NUMRANGE: push_numrange(L, js_ret_num(i), js_ret_vec(i, 0)); break;
    case T_NUMSEQ: { char* q = js_ret_str(i); push_numseq_str(L, q ? q : ""); free(q); break; }
    case T_COLORSEQ: { char* q = js_ret_str(i); push_colorseq_str(L, q ? q : ""); free(q); break; }
    case T_BRICKCOLOR: push_bc(L, bc_of_number((int)js_ret_num(i))); break;
    case T_FONT: { char* s = js_ret_str(i); push_font(L, s ? s : "", (int)js_ret_num(i), (int)js_ret_vec(i, 0)); free(s); break; }
    case T_RECT: push_rect(L, js_ret_num(i), js_ret_vec(i, 0), js_ret_vec(i, 1), js_ret_vec(i, 2)); break;
    case T_DATETIME: push_dt(L, js_ret_num(i)); break;
    case T_AXES: { int m = (int)js_ret_num(i); AxesV* u = (AxesV*)lua_newuserdata(L, sizeof(AxesV)); u->x = m & 1; u->y = (m & 2) != 0; u->z = (m & 4) != 0; luaL_getmetatable(L, AXES_MT); lua_setmetatable(L, -2); break; }
    case T_FACES: { int m = (int)js_ret_num(i); FacesV* u = (FacesV*)lua_newuserdata(L, sizeof(FacesV)); for (int k = 0; k < 6; k++) u->f[k] = (m >> k) & 1; luaL_getmetatable(L, FACES_MT); lua_setmetatable(L, -2); break; }
    case T_BUFFER: { int len = js_ret_buf_len(i); void* p = lua_newbuffer(L, len); if (len) js_ret_buf_copy(i, p); break; }
    case T_CONTENT: { // Content.fromUri / fromObject / none (lib_raycast.h)
        int kind = (int)js_ret_vec(i, 0);
        lua_getref(L, raycast_lib_ref); lua_getfield(L, -1, "Content");
        if (kind == 1) { lua_getfield(L, -1, "fromUri"); char* q = js_ret_str(i); lua_pushstring(L, q ? q : ""); free(q); lua_call(L, 1, 1); }
        else if (kind == 2) { lua_getfield(L, -1, "fromObject"); push_instance(L, (int)js_ret_num(i)); lua_call(L, 1, 1); }
        else lua_getfield(L, -1, "none");
        lua_remove(L, -2); lua_remove(L, -2);
        break;
    }
    case T_HANDLE: { // InstanceHandle.new(target or nil) (lib_raycast.h)
        lua_getref(L, raycast_lib_ref); lua_getfield(L, -1, "InstanceHandle"); lua_getfield(L, -1, "new");
        push_instance(L, (int)js_ret_num(i));
        lua_call(L, 1, 1); lua_remove(L, -2); lua_remove(L, -2);
        break;
    }
    case T_RAY: { // Ray.new(Origin, Direction) (lib_raycast.h)
        lua_getref(L, raycast_lib_ref); lua_getfield(L, -1, "Ray"); lua_getfield(L, -1, "new");
        lua_pushvector(L, (float)js_ret_vec(i, 0), (float)js_ret_vec(i, 1), (float)js_ret_vec(i, 2));
        lua_pushvector(L, (float)js_ret_vec(i, 3), (float)js_ret_vec(i, 4), (float)js_ret_vec(i, 5));
        lua_call(L, 2, 1); lua_remove(L, -2); lua_remove(L, -2);
        break;
    }
    case T_PHYSPROPS: { // density in n, friction, elasticity and frictionWeight in v, "elasticityWeight,acousticAbsorption" in s
        char* s = js_ret_str(i); double ew = 1, aa = 0;
        if (s) { sscanf(s, "%lf,%lf", &ew, &aa); free(s); }
        push_physprops(L, js_ret_num(i), js_ret_vec(i, 0), js_ret_vec(i, 1), js_ret_vec(i, 2), ew, aa);
        break;
    }
    case T_TWEENINFO: {
        char* s = js_ret_str(i);
        std::string k = s ? s : "Quad,Out";
        free(s);
        size_t c = k.find(',');
        push_ti(L, js_ret_num(i), k.substr(0, c).c_str(), c == std::string::npos ? "Out" : k.substr(c + 1).c_str(), (int)js_ret_vec(i, 0), (int)js_ret_vec(i, 1), js_ret_vec(i, 2));
        break;
    }
    case T_ENUM: {
        char* s = js_ret_str(i);
        std::string full = s ? s : "";
        free(s);
        size_t dot = full.find('.');
        push_enum(L, full.substr(0, dot).c_str(), dot == std::string::npos ? "" : full.substr(dot + 1).c_str(), (int)js_ret_num(i));
        break;
    }
    case T_METHOD:
        lua_pushstring(L, key);
        lua_pushcclosurek(L, method_call, key, 1, nullptr);
        break;
    case T_SIGNAL: {
        // Its instance and event from JS (an event read off an instance, or a method's signal).
        char* ev = js_ret_str(i);
        Signal* s = (Signal*)lua_newuserdata(L, sizeof(Signal));
        s->h = (int)js_ret_num(i);
        strncpy(s->ev, ev ? ev : key, sizeof(s->ev) - 1);
        free(ev);
        s->ev[sizeof(s->ev) - 1] = 0;
        luaL_getmetatable(L, SIGNAL_MT);
        lua_setmetatable(L, -2);
        break;
    }
    default: { char* s = js_ret_str(i); std::string m = s ? s : "error"; free(s); luaL_error(L, "%s", m.c_str()); }
    }
    return i + 1;
}

// ------------------------------------------------------------------ Instance
static int inst_index(lua_State* L) {
    int h = check_instance(L, 1);
    const char* key = luaL_checkstring(L, 2);
    if (!strcmp(key, "WaitForChild")) { lua_getref(L, waitforchild_ref); return 1; }
    if (!strcmp(key, "Raycast")) { lua_getref(L, raycast_ref); return 1; }
    if (!strcmp(key, "ViewportPointToRay")) { lua_getref(L, vp2ray_ref); return 1; }
    if (!strcmp(key, "UnitRay") || !strcmp(key, "SelectedControlPointData") || !strcmp(key, "User")) { lua_getref(L, unitray_ref); lua_pushvalue(L, 1); lua_pushstring(L, key); lua_call(L, 2, 1); if (!lua_isnil(L, -1)) return 1; lua_pop(L, 1); } // (a Mouse's, a Path2D's, a Player's; else the name as usual)
    if (!strcmp(key, "ScreenPointToRay")) { lua_getref(L, sp2ray_ref); return 1; }
    if (!strcmp(key, "GetWaypoints")) { lua_getref(L, getwaypoints_ref); return 1; }
    js_index(h, key);
    if (js_ret_count() > 0 && js_ret_tag(0) == T_METHOD) { // a method written in Luau replaces the engine's stub (lib_callbacks.h methods)
        lua_getref(L, callbacks_ref); lua_getfield(L, -1, "methods");
        if (lua_istable(L, -1)) { lua_getfield(L, -1, key); if (lua_isfunction(L, -1)) { lua_remove(L, -2); lua_remove(L, -2); return 1; } lua_pop(L, 1); }
        lua_pop(L, 2);
    }
    push_ret(L, 0, h, key);
    return 1;
}
// lib_callbacks.h's set(self, key, fn or nil), with the instance and value at idx 1 and 3.
static void callback_set(lua_State* L, bool clear) {
    lua_getref(L, callbacks_ref); lua_getfield(L, -1, "set"); lua_remove(L, -2);
    lua_pushvalue(L, 1); lua_pushvalue(L, 2);
    if (clear) lua_pushnil(L); else lua_pushvalue(L, 3);
    lua_call(L, 3, 0);
}

static int inst_newindex(lua_State* L) {
    int h = check_instance(L, 1);
    const char* key = luaL_checkstring(L, 2);
    bool fn = lua_type(L, 3) == LUA_TFUNCTION;
    js_args_clear();
    send_arg(L, 3); // (a function: the engine checks the member is a callback, and keeps no value)
    js_newindex(h, key);
    if (js_ret_count() > 0 && js_ret_tag(0) == T_ERR) push_ret(L, 0, h, key); // raises
    if (fn || lua_isnil(L, 3)) callback_set(L, !fn); // the function kept in Luau (lib_callbacks.h); nil clears it
    return 0;
}

// A yield where Luau can't (in a metamethod, or a function a C function called): Luau's own error, raised before the
// thread is queued to be resumed (else the scheduler later resumes it dead: "cannot resume dead coroutine").
[[noreturn]] static void no_yield(lua_State* L) { luaL_error(L, "attempt to yield across metamethod/C-call boundary"); abort(); }
static int method_call(lua_State* L) {
    const char* method = lua_tostring(L, lua_upvalueindex(1));
    int h = to_instance(L, 1);
    if (!h) luaL_error(L, "Expected ':' not '.' calling member function %s", method);
    int n = lua_gettop(L);
    js_args_clear();
    for (int i = 2; i <= n; i++) send_arg(L, i);
    int nret = js_call(h, method);
    if (int yh = js_yield_h()) {
        // Like Signal:Wait(): a one-shot connection resumes this thread with the event's args.
        if (!lua_isyieldable(L)) no_yield(L);
        char* ev = js_yield_ev();
        lua_pushthread(L);
        int ref = lua_ref(L, -1);
        lua_pop(L, 1);
        js_connect(yh, ev, -ref);
        free(ev);
        return lua_yield(L, 0);
    }
    for (int i = 0, c = 0; i < nret; i++) c = push_ret(L, c, h, method);
    return nret;
}

static int inst_tostring(lua_State* L) {
    int h = check_instance(L, 1);
    js_index(h, "Name");
    char* s = js_ret_str(0);
    lua_pushstring(L, s);
    free(s);
    return 1;
}

static int instance_new(lua_State* L) {
    const char* cls = luaL_checkstring(L, 1);
    int h = js_new(cls);
    if (h <= 0) luaL_error(L, "Unable to create an Instance of type \"%s\"", cls);
    push_instance(L, h);
    if (lua_gettop(L) >= 3 && !lua_isnil(L, 2)) {
        // Instance.new(class, parent)
        js_args_clear();
        send_arg(L, 2);
        js_newindex(h, "Parent");
        if (js_ret_count() > 0 && js_ret_tag(0) == T_ERR) push_ret(L, 0, h, "Parent"); // raises
    }
    return 1;
}

// Instance.fromExisting(existing) (datatypes/Instance.yaml): a new object of its class with its property values, none of
// its descendants, whatever its Archivable (the engine's Instance.__studioFromExisting).
static int instance_from_existing(lua_State* L) {
    if (!to_instance(L, 1)) luaL_error(L, "invalid argument #1 to 'fromExisting' (Instance expected, got %s)", luaL_typename(L, 1));
    lua_getfield(L, 1, "__studioFromExisting");
    lua_pushvalue(L, 1);
    lua_call(L, 1, 1);
    return 1;
}

// ------------------------------------------------------------------ signals
static int signal_connect(lua_State* L) {
    Signal* s = (Signal*)luaL_checkudata(L, 1, SIGNAL_MT);
    luaL_checktype(L, 2, LUA_TFUNCTION);
    int ref = lua_ref(L, 2);
    int id = js_connect(s->h, s->ev, ref);
    int* c = (int*)lua_newuserdata(L, sizeof(int) * 2);
    c[0] = id;
    c[1] = ref;
    luaL_getmetatable(L, CONN_MT);
    lua_setmetatable(L, -2);
    return 1;
}

static int conn_disconnect(lua_State* L) {
    int* c = (int*)luaL_checkudata(L, 1, CONN_MT);
    if (c[0]) {
        // If the instance was destroyed, the connection already ended and JS
        // released its ref; unref only a live one (never twice).
        if (js_connected(c[0])) { js_disconnect(c[0]); lua_unref(L, c[1]); }
        c[0] = 0;
    }
    return 0;
}

static int signal_wait(lua_State* L);

static int signal_index(lua_State* L) {
    const char* key = luaL_checkstring(L, 2);
    // connect and wait: the deprecated lower-case names. Once: lib_callbacks.h's once (a connection that lets go first).
    if (!strcmp(key, "Connect") || !strcmp(key, "connect")) lua_pushcfunction(L, signal_connect, "Connect");
    else if (!strcmp(key, "Wait") || !strcmp(key, "wait")) lua_pushcfunction(L, signal_wait, "Wait");
    else if (!strcmp(key, "Once")) { lua_getref(L, callbacks_ref); lua_getfield(L, -1, "once"); lua_remove(L, -2); }
    else luaL_error(L, "%s is not a valid member of RBXScriptSignal", key);
    return 1;
}

static int conn_index(lua_State* L) {
    const char* key = luaL_checkstring(L, 2);
    if (!strcmp(key, "Disconnect") || !strcmp(key, "disconnect")) lua_pushcfunction(L, conn_disconnect, "Disconnect");
    else if (!strcmp(key, "Connected")) { int id = ((int*)luaL_checkudata(L, 1, CONN_MT))[0]; lua_pushboolean(L, id != 0 && js_connected(id)); }
    else luaL_error(L, "%s is not a valid member of RBXScriptConnection", key);
    return 1;
}

// The run that the value at idx of L (a function or a thread) belongs to; 0 for none.
static int run_of(lua_State* L, int idx) {
    if (!lua_checkstack(L, 3)) return 0;
    lua_getfenv(L, idx);
    if (!lua_istable(L, -1)) { lua_pop(L, 1); return 0; }
    lua_getref(L, runs_ref);
    lua_insert(L, -2);
    lua_rawget(L, -2);
    int r = (int)lua_tointeger(L, -1);
    lua_pop(L, 2);
    return r;
}
static bool stopped(lua_State* L, int idx) { int r = run_of(L, idx); return r && dead_runs.count(r); }

// ------------------------------------------------------------------ scheduler
static void report_error(lua_State* T) {
    std::string msg = lua_tostring(T, -1) ? lua_tostring(T, -1) : "error";
    std::string trace = lua_debugtrace(T);
    // The script whose thread this is: its environment's `script` (0 when none, as for the engine's own code).
    int h = 0;
    if (lua_checkstack(T, 2)) { lua_getglobal(T, "script"); if (lua_type(T, -1) == LUA_TUSERDATA) h = to_instance(T, -1); lua_pop(T, 1); }
    js_script_error(msg.c_str(), trace.c_str(), h);
}

// Script timeout, as Roblox Studio's (default 10 s): a resumption that runs that long without
// yielding stops with Roblox's error, instead of hanging the page. Luau calls the interrupt at
// loop back-edges and calls; the clock (a call out to JS) is read every 4096 of them.
static double script_timeout_ms = 10000, deadline_ms = 0;
static int resume_depth = 0;
static void interrupt_cb(lua_State* L, int gc) {
    static unsigned n = 0;
    if (gc >= 0 || resume_depth == 0 || (++n & 4095)) return;
    if (emscripten_get_now() > deadline_ms) luaL_error(L, "Script timeout: exhausted allowed execution time");
}

// Resume thread T (whose ref is `ref`) with nargs on its stack. Drops the ref unless it yielded.
static void resume(lua_State* T, int ref, int nargs, lua_State* from = nullptr) {
    // Whatever yields (task.wait, Signal:Wait) takes its own ref to the thread,
    // so the caller's ref is dropped in every case. `from` (the calling thread,
    // for task.spawn) keeps nested resumes inside Luau's C-call limit.
    // The timeout counts from the outermost resume (a task.spawn inside it shares its time).
    if (resume_depth++ == 0) deadline_ms = emscripten_get_now() + script_timeout_ms;
    int st = lua_resume(T, from, nargs);
    resume_depth--;
    if (st != LUA_OK && st != LUA_YIELD) report_error(T);
    lua_unref(L0, ref);
}

static int task_wait(lua_State* L) {
    if (!lua_isyieldable(L)) no_yield(L);
    double t = luaL_optnumber(L, 1, 0);
    if (t < 1.0 / 60) t = 1.0 / 60;
    lua_pushthread(L);
    int ref = lua_ref(L, -1);
    lua_pop(L, 1);
    waiters.push_back({ ref, now_s + t, now_s });
    return lua_yield(L, 0);
}

static int signal_wait(lua_State* L) {
    // Signal:Wait() as a one-shot connection that resumes this thread.
    Signal* s = (Signal*)luaL_checkudata(L, 1, SIGNAL_MT);
    if (!lua_isyieldable(L)) no_yield(L);
    lua_pushthread(L);
    int ref = lua_ref(L, -1);
    lua_pop(L, 1);
    js_connect(s->h, s->ev, -ref); // negative ref: resume a waiting thread once
    return lua_yield(L, 0);
}

// Run function at stack top of L0 in a new thread with nargs taken from `args` builder.
static lua_State* new_thread_with(int fnref, int& tref) {
    lua_State* T = lua_newthread(L0);
    tref = lua_ref(L0, -1);
    lua_pop(L0, 1);
    lua_getref(T, fnref);
    return T;
}

static int task_spawn(lua_State* L) {
    int n = lua_gettop(L);
    if (lua_type(L, 1) == LUA_TTHREAD) {
        // task.spawn(thread, ...): resume a thread now with the arguments.
        lua_State* T = lua_tothread(L, 1);
        int tref = lua_ref(L, 1);
        lua_xmove(L, T, n - 1);
        resume(T, tref, n - 1, L);
        lua_settop(L, 1);
        return 1; // the thread (as Roblox's task.spawn returns it)
    }
    luaL_checktype(L, 1, LUA_TFUNCTION);
    lua_State* T = lua_newthread(L);
    int tref = lua_ref(L, -1);
    lua_pop(L, 1);
    lua_xmove(L, T, n); // function + args
    lua_getref(L, tref); // (returned, so task.cancel can stop it; resume releases the ref)
    resume(T, tref, n - 1, L);
    return 1;
}

static int task_delay(lua_State* L) {
    double t = luaL_checknumber(L, 1);
    luaL_checktype(L, 2, LUA_TFUNCTION);
    lua_State* T = lua_newthread(L);
    int tref = lua_ref(L, -1);
    lua_pop(L, 1);
    int n = lua_gettop(L);
    for (int i = 2; i <= n; i++) lua_pushvalue(L, i);
    lua_xmove(L, T, n - 1); // the function and its arguments
    waiters.push_back({ tref, now_s + t, -1, n - 2 }); // since < 0: start the function with nargs
    lua_getref(L, tref); // returns the thread, so task.cancel can stop it (Roblox)
    return 1;
}

// Roblox's legacy globals (globals/RobloxGlobals.yaml): wait, delay and spawn take "a minimum duration of 29
// milliseconds" (wait's default 0.03); wait returns the "actual time yielded" and the "total time since the software was
// initialized" (elapsedTime()); spawn's function is "invoked with two arguments": the time from the call to the start,
// and elapsedTime() (delay's function gets the same: UNSURE, its page doesn't say).
static const double LEGACY_MIN = 0.029;
static int g_wait(lua_State* L) {
    if (!lua_isyieldable(L)) no_yield(L);
    double t = luaL_optnumber(L, 1, 0.03);
    if (!(t >= LEGACY_MIN)) t = LEGACY_MIN;
    lua_pushthread(L);
    int ref = lua_ref(L, -1);
    lua_pop(L, 1);
    waiters.push_back({ ref, now_s + t, now_s, 0, 1 });
    return lua_yield(L, 0);
}
static int g_delay(lua_State* L) {
    double t = luaL_optnumber(L, 1, LEGACY_MIN);
    luaL_checktype(L, 2, LUA_TFUNCTION);
    if (!(t >= LEGACY_MIN)) t = LEGACY_MIN;
    lua_State* T = lua_newthread(L);
    int tref = lua_ref(L, -1);
    lua_pop(L, 1);
    lua_pushvalue(L, 2);
    lua_xmove(L, T, 1);
    waiters.push_back({ tref, now_s + t, -1, 0, 2, now_s });
    return 0;
}

// task.defer(f or thread, ...): runs it, with the arguments, "at the end of the current resumption cycle": it joins the
// engine's queue of deferred work (web/luau.js flush), behind the event handlers already fired, as Roblox's deferred
// events and deferred threads share one queue; that queue runs when the current script yields or ends, before anything
// waiting for a later time, and what it adds runs in the same pass. The legacy global spawn(f) runs "the next time
// Roblox's Task Scheduler runs an update cycle": at the next scheduler step, without arguments.
static int defer_thread(lua_State* L, bool nextStep) {
    int n = lua_gettop(L);
    lua_State* T;
    int tref;
    if (lua_type(L, 1) == LUA_TTHREAD) { T = lua_tothread(L, 1); lua_pushvalue(L, 1); tref = lua_ref(L, -1); lua_pop(L, 1); lua_xmove(L, T, n - 1); }
    else {
        luaL_checktype(L, 1, LUA_TFUNCTION);
        T = lua_newthread(L); tref = lua_ref(L, -1); lua_pop(L, 1);
        for (int i = 1; i <= n; i++) lua_pushvalue(L, i);
        lua_xmove(L, T, n); // the function and its arguments
    }
    if (nextStep) waiters.push_back({ tref, now_s + LEGACY_MIN, -1, 0, 2, now_s }); // (the legacy spawn: its function alone, at least 29 ms on)
    else { int id = next_defer_id++; deferq.push_back({ id, tref, n - 1 }); js_defer(id); }
    lua_getref(L, tref);
    return 1;
}
static int task_defer(lua_State* L) { return defer_thread(L, false); }
static int g_spawn(lua_State* L) { luaL_checktype(L, 1, LUA_TFUNCTION); lua_settop(L, 1); return defer_thread(L, true); }
// The engine's queue reached deferred thread `id` (web/luau.js flush): resume it, unless task.cancel or its script's
// stop took it out meanwhile.
extern "C" EMSCRIPTEN_KEEPALIVE void cs_run_deferred(int id) {
    for (size_t i = 0; i < deferq.size(); i++) {
        if (deferq[i].id != id) continue;
        Deferred d = deferq[i];
        deferq.erase(deferq.begin() + i);
        lua_getref(L0, d.thread_ref);
        lua_State* T = lua_tothread(L0, -1);
        bool gone = stopped(L0, -1);
        lua_pop(L0, 1);
        if (gone) { lua_unref(L0, d.thread_ref); return; }
        resume(T, d.thread_ref, d.nargs);
        return;
    }
}

// task.cancel(thread): it never runs or resumes.
static int task_cancel(lua_State* L) {
    luaL_checktype(L, 1, LUA_TTHREAD);
    lua_State* target = lua_tothread(L, 1);
    auto drop = [&](auto& list) {
        for (size_t i = 0; i < list.size();) {
            lua_getref(L, list[i].thread_ref);
            bool same = lua_tothread(L, -1) == target;
            lua_pop(L, 1);
            if (same) { lua_unref(L, list[i].thread_ref); list.erase(list.begin() + i); }
            else i++;
        }
    };
    drop(waiters); drop(deferq);
    return 0;
}

static int g_print(lua_State* L, int level) {
    int n = lua_gettop(L);
    std::string out;
    for (int i = 1; i <= n; i++) {
        size_t len;
        const char* s = luaL_tolstring(L, i, &len);
        if (i > 1) out += " ";
        out.append(s, len);
        lua_pop(L, 1);
    }
    js_print(out.c_str(), level);
    return 0;
}
static int l_typeof(lua_State* L) {
    if (lua_type(L, 1) == LUA_TVECTOR) { lua_pushstring(L, "Vector3"); return 1; }
    // Datatypes written in Luau (Ray, RaycastParams, RaycastResult) are tables whose metatable names them; the Objects
    // written there (lib_test.h's TestCase and the rest) are newproxy userdata named the same way.
    if ((lua_type(L, 1) == LUA_TTABLE || lua_type(L, 1) == LUA_TUSERDATA) && lua_getmetatable(L, 1)) {
        lua_getfield(L, -1, "__type");
        if (lua_type(L, -1) == LUA_TSTRING) return 1;
        lua_pop(L, 2);
    }
    lua_pushvalue(L, lua_upvalueindex(1));
    lua_pushvalue(L, 1);
    lua_call(L, 1, 1);
    return 1;
}
static int l_print(lua_State* L) { return g_print(L, 0); }
// time(): seconds the game has been running (the frame clock). tick(): Unix time, deprecated in Roblox but still common.
EM_JS(double, js_unix_time, (), { return Date.now() / 1000; });
static int l_time(lua_State* L) { lua_pushnumber(L, now_s); return 1; }
static int l_tick(lua_State* L) { lua_pushnumber(L, js_unix_time()); return 1; }
EM_JS(double, js_elapsed, (), { return (typeof performance !== 'undefined' ? performance.now() : Date.now()) / 1000; });
static int l_elapsedTime(lua_State* L) { lua_pushnumber(L, js_elapsed()); return 1; }
// collectgarbage: "Roblox's Luau sandbox only allows the count option to be used (the total memory in use by Luau, in
// kilobytes)" (globals/LuaGlobals.yaml; the error's text is OURS).
static int l_collectgarbage(lua_State* L) {
    const char* op = luaL_optstring(L, 1, "collect");
    if (strcmp(op, "count")) luaL_error(L, "collectgarbage must be called with 'count'; use gcinfo() instead");
    lua_pushnumber(L, lua_gc(L, LUA_GCCOUNT, 0) + lua_gc(L, LUA_GCCOUNTB, 0) / 1024.0);
    return 1;
}
// debug.profilebegin(label) / profileend: MicroProfiler labels (libraries/debug.yaml); there's no profiler here, so they're
// accepted and do nothing (OURS). debug.setmemorycategory(tag) returns "the name of the current thread's previous memory
// category"; resetmemorycategory resets it (OURS: one category for every thread, "" until one is set).
static std::string g_memcat;
static int l_profilebegin(lua_State* L) { luaL_checkstring(L, 1); return 0; }
static int l_profileend(lua_State* L) { return 0; }
static int l_setmemorycategory(lua_State* L) { std::string old = g_memcat; g_memcat = luaL_checkstring(L, 1); lua_pushstring(L, old.c_str()); return 1; }
static int l_resetmemorycategory(lua_State* L) { g_memcat.clear(); return 0; }
// printidentity(prefix = "Current identity is"): a game script's identity, 2 (OURS, UNSURE). version(): Roblox's
// "Generation.Version.Patch.Commit" form; Claude Studio has none of Roblox's numbers (OURS: 0.0.0.0).
static int l_printidentity(lua_State* L) { std::string s = luaL_optstring(L, 1, "Current identity is"); s += " 2"; js_print(s.c_str(), 0); return 0; }
static int l_version(lua_State* L) { lua_pushstring(L, "0.0.0.0"); return 1; }
static int l_warn(lua_State* L) { return g_print(L, 1); }
#include "more_globals.h"

// ------------------------------------------------------------------ Vector3
static int vec_new(lua_State* L) {
    lua_pushvector(L, (float)luaL_optnumber(L, 1, 0), (float)luaL_optnumber(L, 2, 0), (float)luaL_optnumber(L, 3, 0));
    return 1;
}

// Vector3 methods (Roblox's): a:Dot(b), a:Cross(b), a:Lerp(b, t), a:FuzzyEq(b, eps), a:Angle(b, axis?), Abs/Floor/Ceil/Sign, Min/Max(...).
static int vec_dot(lua_State* L) { const float* a = luaL_checkvector(L, 1); const float* b = luaL_checkvector(L, 2); lua_pushnumber(L, (double)a[0] * b[0] + (double)a[1] * b[1] + (double)a[2] * b[2]); return 1; }
static int vec_cross(lua_State* L) { const float* a = luaL_checkvector(L, 1); const float* b = luaL_checkvector(L, 2); lua_pushvector(L, a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]); return 1; }
static int vec_lerp(lua_State* L) { const float* a = luaL_checkvector(L, 1); const float* b = luaL_checkvector(L, 2); float t = (float)luaL_checknumber(L, 3); lua_pushvector(L, a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t); return 1; }
static int vec_fuzzyeq(lua_State* L) {
    const float* a = luaL_checkvector(L, 1); const float* b = luaL_checkvector(L, 2); double e = luaL_optnumber(L, 3, 1e-5);
    lua_pushboolean(L, std::fabs(a[0] - b[0]) <= e && std::fabs(a[1] - b[1]) <= e && std::fabs(a[2] - b[2]) <= e); return 1;
}
static int vec_angle(lua_State* L) {
    const float* a = luaL_checkvector(L, 1); const float* b = luaL_checkvector(L, 2);
    double cx = a[1] * b[2] - a[2] * b[1], cy = a[2] * b[0] - a[0] * b[2], cz = a[0] * b[1] - a[1] * b[0];
    double ang = std::atan2(std::sqrt(cx * cx + cy * cy + cz * cz), (double)a[0] * b[0] + (double)a[1] * b[1] + (double)a[2] * b[2]);
    if (lua_isvector(L, 3)) { const float* ax = lua_tovector(L, 3); if (cx * ax[0] + cy * ax[1] + cz * ax[2] < 0) ang = -ang; } // signed about `axis`
    lua_pushnumber(L, ang); return 1;
}
#define VEC_MAP(name, f) static int name(lua_State* L) { const float* a = luaL_checkvector(L, 1); lua_pushvector(L, f(a[0]), f(a[1]), f(a[2])); return 1; }
static float sgnf(float x) { return x > 0 ? 1.f : x < 0 ? -1.f : 0.f; }
VEC_MAP(vec_abs, std::fabs) VEC_MAP(vec_floor, std::floor) VEC_MAP(vec_ceil, std::ceil) VEC_MAP(vec_sign, sgnf)
static int vec_minmax(lua_State* L, bool mx) {
    const float* a = luaL_checkvector(L, 1); float r[3] = { a[0], a[1], a[2] };
    for (int i = 2; i <= lua_gettop(L); i++) { const float* b = luaL_checkvector(L, i); for (int k = 0; k < 3; k++) r[k] = mx ? std::fmax(r[k], b[k]) : std::fmin(r[k], b[k]); }
    lua_pushvector(L, r[0], r[1], r[2]); return 1;
}
static int vec_min(lua_State* L) { return vec_minmax(L, false); }
static int vec_max(lua_State* L) { return vec_minmax(L, true); }

static int vec_index(lua_State* L) {
    const float* v = luaL_checkvector(L, 1);
    const char* k = luaL_checkstring(L, 2);
    // Components: the VM's fast path covers most reads, but not every one (a
    // vector read back out of a table comes here), so answer them too.
    if ((k[0] == 'X' || k[0] == 'Y' || k[0] == 'Z' || k[0] == 'x' || k[0] == 'y' || k[0] == 'z') && k[1] == 0) { lua_pushnumber(L, v[(k[0] | 32) - 'x']); return 1; }
    double m = std::sqrt((double)v[0] * v[0] + (double)v[1] * v[1] + (double)v[2] * v[2]);
    if (!strcmp(k, "Magnitude")) { lua_pushnumber(L, m); return 1; }
    if (!strcmp(k, "Unit")) {
        float s = m > 0 ? (float)(1.0 / m) : 0.f;
        lua_pushvector(L, v[0] * s, v[1] * s, v[2] * s);
        return 1;
    }
    if (!strcmp(k, "Dot")) { lua_pushcfunction(L, vec_dot, "Dot"); return 1; }
    if (!strcmp(k, "Cross")) { lua_pushcfunction(L, vec_cross, "Cross"); return 1; }
    if (!strcmp(k, "Lerp")) { lua_pushcfunction(L, vec_lerp, "Lerp"); return 1; }
    if (!strcmp(k, "FuzzyEq")) { lua_pushcfunction(L, vec_fuzzyeq, "FuzzyEq"); return 1; }
    if (!strcmp(k, "Angle")) { lua_pushcfunction(L, vec_angle, "Angle"); return 1; }
    if (!strcmp(k, "Abs")) { lua_pushcfunction(L, vec_abs, "Abs"); return 1; }
    if (!strcmp(k, "Floor")) { lua_pushcfunction(L, vec_floor, "Floor"); return 1; }
    if (!strcmp(k, "Ceil")) { lua_pushcfunction(L, vec_ceil, "Ceil"); return 1; }
    if (!strcmp(k, "Sign")) { lua_pushcfunction(L, vec_sign, "Sign"); return 1; }
    if (!strcmp(k, "Min")) { lua_pushcfunction(L, vec_min, "Min"); return 1; }
    if (!strcmp(k, "Max")) { lua_pushcfunction(L, vec_max, "Max"); return 1; }
    luaL_error(L, "%s is not a valid member of Vector3", k);
    return 0;
}

// ------------------------------------------------------------------ Color3
static void rgb_to_hsv(double r, double g, double b, double* h, double* s, double* v) {
    double mx = std::fmax(r, std::fmax(g, b)), mn = std::fmin(r, std::fmin(g, b)), d = mx - mn;
    *v = mx; *s = mx > 0 ? d / mx : 0;
    if (d == 0) { *h = 0; return; }
    double hh = mx == r ? std::fmod((g - b) / d, 6.0) : mx == g ? (b - r) / d + 2 : (r - g) / d + 4;
    hh /= 6; if (hh < 0) hh += 1;
    *h = hh;
}
static int color_new(lua_State* L) {
    push_color(L, luaL_optnumber(L, 1, 0), luaL_optnumber(L, 2, 0), luaL_optnumber(L, 3, 0));
    return 1;
}
static int color_fromRGB(lua_State* L) {
    push_color(L, luaL_optnumber(L, 1, 0) / 255.0, luaL_optnumber(L, 2, 0) / 255.0, luaL_optnumber(L, 3, 0) / 255.0);
    return 1;
}
static int color_fromHSV(lua_State* L) {
    double h = luaL_checknumber(L, 1), s = luaL_checknumber(L, 2), v = luaL_checknumber(L, 3);
    h = std::fmod(h, 1.0); if (h < 0) h += 1;
    double f = h * 6, c = v * s, x = c * (1 - std::fabs(std::fmod(f, 2.0) - 1)), m = v - c, r = 0, g = 0, b = 0;
    switch ((int)f % 6) { case 0: r = c; g = x; break; case 1: r = x; g = c; break; case 2: g = c; b = x; break;
                          case 3: g = x; b = c; break; case 4: r = x; b = c; break; default: r = c; b = x; }
    push_color(L, r + m, g + m, b + m);
    return 1;
}
static int color_fromHex(lua_State* L) {
    const char* s = luaL_checkstring(L, 1);
    if (*s == '#') s++;
    size_t n = strlen(s);
    char buf[7] = {0};
    if (n == 3) { for (int i = 0; i < 3; i++) buf[2 * i] = buf[2 * i + 1] = s[i]; }
    else if (n == 6) memcpy(buf, s, 6);
    else luaL_error(L, "Unable to convert characters to hex value");
    for (int i = 0; i < 6; i++) if (!isxdigit((unsigned char)buf[i])) luaL_error(L, "Unable to convert characters to hex value");
    long v = strtol(buf, nullptr, 16);
    push_color(L, ((v >> 16) & 255) / 255.0, ((v >> 8) & 255) / 255.0, (v & 255) / 255.0);
    return 1;
}
static int color_lerp(lua_State* L) {
    Color* a = check_color(L, 1); Color* b = check_color(L, 2);
    double t = luaL_checknumber(L, 3);
    push_color(L, a->r + (b->r - a->r) * t, a->g + (b->g - a->g) * t, a->b + (b->b - a->b) * t);
    return 1;
}
static int color_toHSV(lua_State* L) {
    Color* c = check_color(L, 1);
    double h, s, v; rgb_to_hsv(c->r, c->g, c->b, &h, &s, &v);
    lua_pushnumber(L, h); lua_pushnumber(L, s); lua_pushnumber(L, v);
    return 3;
}
static int color_toHex(lua_State* L) {
    Color* c = check_color(L, 1);
    auto byte = [](float f) { int v = (int)std::lround(f * 255.0); return v < 0 ? 0 : v > 255 ? 255 : v; };
    char buf[8];
    snprintf(buf, sizeof buf, "%02x%02x%02x", byte(c->r), byte(c->g), byte(c->b));
    lua_pushstring(L, buf);
    return 1;
}
static int color_index(lua_State* L) {
    Color* c = check_color(L, 1);
    const char* k = luaL_checkstring(L, 2);
    if (!strcmp(k, "R")) { lua_pushnumber(L, c->r); return 1; }
    if (!strcmp(k, "G")) { lua_pushnumber(L, c->g); return 1; }
    if (!strcmp(k, "B")) { lua_pushnumber(L, c->b); return 1; }
    if (!strcmp(k, "Lerp")) { lua_pushcfunction(L, color_lerp, "Lerp"); return 1; }
    if (!strcmp(k, "ToHSV")) { lua_pushcfunction(L, color_toHSV, "ToHSV"); return 1; }
    if (!strcmp(k, "ToHex")) { lua_pushcfunction(L, color_toHex, "ToHex"); return 1; }
    if (!strcmp(k, "GetLuminance")) { lua_pushcfunction(L, color_getLuminance, "GetLuminance"); return 1; }
    if (!strcmp(k, "GetContrastRatio")) { lua_pushcfunction(L, color_getContrastRatio, "GetContrastRatio"); return 1; }
    if (!strcmp(k, "GetContrastingColor")) { lua_pushcfunction(L, color_getContrastingColor, "GetContrastingColor"); return 1; }
    luaL_error(L, "%s is not a valid member of Color3", k);
    return 0;
}
static int color_newindex(lua_State* L) {
    luaL_error(L, "%s cannot be assigned to", luaL_checkstring(L, 2));
    return 0;
}
static int color_eq(lua_State* L) {
    Color* a = to_color(L, 1); Color* b = to_color(L, 2);
    lua_pushboolean(L, a && b && a->r == b->r && a->g == b->g && a->b == b->b);
    return 1;
}
static int color_tostring(lua_State* L) {
    Color* c = check_color(L, 1);
    char buf[96];
    snprintf(buf, sizeof buf, "%.9g, %.9g, %.9g", c->r, c->g, c->b);
    lua_pushstring(L, buf);
    return 1;
}

// ------------------------------------------------------------------ TweenInfo
// TweenInfo.new(time = 1, EasingStyle.Quad, EasingDirection.Out, repeatCount = 0, reverses = false, delayTime = 0)
static const char* enum_arg(lua_State* L, int idx, const char* type, const char* dflt) {
    if (lua_isnoneornil(L, idx)) return dflt;
    EnumItem* e = to_enum(L, idx);
    if (!e || strcmp(e->type, type)) luaL_error(L, "TweenInfo.new: argument %d must be an Enum.%s", idx, type);
    return e->name;
}
static int ti_new(lua_State* L) {
    double time = luaL_optnumber(L, 1, 1);
    const char* style = enum_arg(L, 2, "EasingStyle", "Quad");
    const char* dir = enum_arg(L, 3, "EasingDirection", "Out");
    int repeat = (int)luaL_optnumber(L, 4, 0);
    int reverses = lua_toboolean(L, 5);
    double delay = luaL_optnumber(L, 6, 0);
    push_ti(L, time, style, dir, repeat, reverses, delay);
    return 1;
}
static int ti_index(lua_State* L) {
    TI* t = to_ti(L, 1); if (!t) luaL_typeerror(L, 1, "TweenInfo");
    const char* k = luaL_checkstring(L, 2);
    if (!strcmp(k, "Time")) { lua_pushnumber(L, t->time); return 1; }
    if (!strcmp(k, "DelayTime")) { lua_pushnumber(L, t->delay); return 1; }
    if (!strcmp(k, "RepeatCount")) { lua_pushinteger(L, t->repeat); return 1; }
    if (!strcmp(k, "Reverses")) { lua_pushboolean(L, t->reverses); return 1; }
    if (!strcmp(k, "EasingStyle") || !strcmp(k, "EasingDirection")) {
        bool st = k[6] == 'S';
        const char* type = st ? "EasingStyle" : "EasingDirection", *name = st ? t->style : t->dir;
        int v = js_enum_value(type, name);
        push_enum(L, type, name, v);
        return 1;
    }
    luaL_error(L, "%s is not a valid member of TweenInfo", k);
    return 0;
}
static int ti_tostring(lua_State* L) {
    TI* t = to_ti(L, 1); if (!t) luaL_typeerror(L, 1, "TweenInfo");
    char buf[160];
    snprintf(buf, sizeof buf, "Time:%g DelayTime:%g RepeatCount:%d Reverses:%s EasingDirection:%s EasingStyle:%s", t->time, t->delay, t->repeat, t->reverses ? "true" : "false", t->dir, t->style);
    lua_pushstring(L, buf);
    return 1;
}
static int ti_eq(lua_State* L) {
    TI* a = to_ti(L, 1); TI* b = to_ti(L, 2);
    lua_pushboolean(L, a && b && a->time == b->time && a->delay == b->delay && a->repeat == b->repeat && a->reverses == b->reverses && !strcmp(a->style, b->style) && !strcmp(a->dir, b->dir));
    return 1;
}

// ------------------------------------------------------------------ Enum
static int enumitem_index(lua_State* L) {
    EnumItem* e = to_enum(L, 1);
    if (!e) luaL_typeerror(L, 1, "EnumItem");
    const char* k = luaL_checkstring(L, 2);
    if (!strcmp(k, "Name")) { lua_pushstring(L, e->name); return 1; }
    if (!strcmp(k, "Value")) { lua_pushinteger(L, e->value); return 1; }
    if (!strcmp(k, "EnumType")) { push_enum_type(L, e->type); return 1; }
    luaL_error(L, "%s is not a valid member of \"Enum.%s.%s\"", k, e->type, e->name);
    return 0;
}
static int enumitem_tostring(lua_State* L) {
    EnumItem* e = to_enum(L, 1);
    if (!e) luaL_typeerror(L, 1, "EnumItem");
    lua_pushfstring(L, "Enum.%s.%s", e->type, e->name);
    return 1;
}
static int enumitem_eq(lua_State* L) {
    EnumItem* a = to_enum(L, 1); EnumItem* b = to_enum(L, 2);
    lua_pushboolean(L, a && b && !strcmp(a->type, b->type) && !strcmp(a->name, b->name));
    return 1;
}
// An Enum type (Enum.Material): a table holding its name; items resolve on index.
static int enum_getitems(lua_State* L) {
    luaL_checktype(L, 1, LUA_TTABLE);
    lua_rawgetfield(L, 1, "__name");
    std::string type = luaL_checkstring(L, -1);
    lua_pop(L, 1);
    int n = js_enum_items(type.c_str());
    lua_createtable(L, n, 0);
    for (int i = 0; i < n; i++) { push_ret(L, i, 0, ""); lua_rawseti(L, -2, i + 1); }
    return 1;
}
// Enum.<type>:FromName(name) / FromValue(value) (datatypes/Enum.yaml): the EnumItem with that name or integer value,
// or nil when there's none.
static int enum_fromname(lua_State* L) {
    luaL_checktype(L, 1, LUA_TTABLE);
    lua_rawgetfield(L, 1, "__name");
    std::string type = luaL_checkstring(L, -1);
    lua_pop(L, 1);
    const char* k = luaL_checkstring(L, 2);
    int v = js_enum_value(type.c_str(), k);
    if (v == (int)-2147483648) lua_pushnil(L); else push_enum(L, type.c_str(), k, v);
    return 1;
}
static int enum_fromvalue(lua_State* L) {
    luaL_checktype(L, 1, LUA_TTABLE);
    double want = luaL_checknumber(L, 2);
    lua_settop(L, 1);
    enum_getitems(L);                   // [enum, items]
    int n = lua_objlen(L, 2);
    for (int i = 1; i <= n; i++) {
        lua_rawgeti(L, 2, i);
        lua_getfield(L, -1, "Value");
        bool hit = lua_tonumber(L, -1) == want;
        lua_pop(L, 1);
        if (hit) return 1;
        lua_pop(L, 1);
    }
    lua_pushnil(L);
    return 1;
}
static int enumtype_index(lua_State* L) {
    luaL_checktype(L, 1, LUA_TTABLE);
    lua_rawgetfield(L, 1, "__name");
    if (!lua_isstring(L, -1)) luaL_error(L, "invalid Enum");
    std::string type = lua_tostring(L, -1);
    lua_pop(L, 1);
    const char* k = luaL_checkstring(L, 2);
    if (!strcmp(k, "GetEnumItems")) { lua_pushcfunction(L, enum_getitems, "GetEnumItems"); return 1; }
    if (!strcmp(k, "FromName")) { lua_pushcfunction(L, enum_fromname, "FromName"); return 1; }
    if (!strcmp(k, "FromValue")) { lua_pushcfunction(L, enum_fromvalue, "FromValue"); return 1; }
    int v = js_enum_value(type.c_str(), k);
    if (v == (int)-2147483648) luaL_error(L, "%s is not a valid member of \"Enum.%s\"", k, type.c_str());
    push_enum(L, type.c_str(), k, v);
    return 1;
}
static int enumtype_tostring(lua_State* L) {
    lua_rawgetfield(L, 1, "__name");
    return 1;
}
static void push_enum_type(lua_State* L, const char* type) {
    lua_getglobal(L, "Enum");
    lua_getfield(L, -1, type);
    lua_remove(L, -2);
}
static int enum_index(lua_State* L) {
    const char* k = luaL_checkstring(L, 2);
    lua_getref(L, enum_types_ref);
    lua_rawgetfield(L, -1, k);
    if (!lua_isnil(L, -1)) return 1;
    lua_pop(L, 2);
    if (!js_enum_type(k)) luaL_error(L, "%s is not a valid member of \"Enum\"", k);
    lua_newtable(L);
    lua_pushstring(L, k);
    lua_rawsetfield(L, -2, "__name");
    luaL_getmetatable(L, ENUM_MT);
    lua_setmetatable(L, -2);
    lua_setreadonly(L, -1, true);
    lua_getref(L, enum_types_ref);
    lua_pushvalue(L, -2);
    lua_rawsetfield(L, -2, k);
    lua_pop(L, 1);
    return 1;
}

// ------------------------------------------------------------------ exports
extern "C" {

// require(ModuleScript) is written in Luau (lib_callbacks.h lib.require), so a module may yield while it loads, as in
// Roblox. These two are its engine side, taken by the lib and then removed from the globals.
// __studio_requireId(m): the ModuleScript's handle, or nil when m isn't one.
static int l_require_id(lua_State* L) {
    int h = to_instance(L, 1);
    bool ok = h != 0;
    if (ok) { js_index(h, "ClassName"); char* cls = js_ret_str(0); ok = cls && !strcmp(cls, "ModuleScript"); free(cls); }
    if (ok) lua_pushinteger(L, h); else lua_pushnil(L);
    return 1;
}
// __studio_requireLoad(h, name): the module's Source compiled, as a function whose globals are its own (script = the
// module), named `name` (its full name: "ReplicatedStorage.Name:line:" in its errors, as a script's); or nil and the
// compile error.
static int l_require_load(lua_State* L) {
    int h = (int)luaL_checkinteger(L, 1);
    std::string name = luaL_optstring(L, 2, "Module");
    js_index(h, "Source");
    char* src = js_ret_str(0);
    static const char* mutableGlobals[] = { "typeof", "game", "Game", "workspace", "Workspace", "script", "plugin", "shared", "_G", nullptr };
    lua_CompileOptions opts = {}; opts.optimizationLevel = 1; opts.debugLevel = 1; opts.mutableGlobals = mutableGlobals;
    size_t blen;
    char* bc = luau_compile(src ? src : "", src ? strlen(src) : 0, &opts, &blen);
    free(src);
    lua_State* T = lua_newthread(L);   // (its sandboxed globals outlive it: the function keeps them)
    luaL_sandboxthread(T);
    push_instance(T, h);
    lua_setglobal(T, "script");
    std::string chunk = "=" + name;
    int st = luau_load(T, chunk.c_str(), bc, blen, 0);
    free(bc);
    if (st != 0) { lua_pushnil(L); lua_xmove(T, L, 1); return 2; }
    lua_xmove(T, L, 1);
    return 1;
}

EMSCRIPTEN_KEEPALIVE void cs_init() {
    L0 = luaL_newstate();
    luaL_openlibs(L0);
    lua_callbacks(L0)->interrupt = interrupt_cb;

    lua_newtable(L0);
    lua_newtable(L0);
    lua_pushstring(L0, "v");
    lua_setfield(L0, -2, "__mode");
    lua_setmetatable(L0, -2);
    inst_cache_ref = lua_ref(L0, -1);
    lua_pop(L0, 1);
    lua_newtable(L0); // runs_ref: a run's environment -> its number (weak keys)
    lua_newtable(L0);
    lua_pushstring(L0, "k");
    lua_setfield(L0, -2, "__mode");
    lua_setmetatable(L0, -2);
    runs_ref = lua_ref(L0, -1);
    lua_pop(L0, 1);

    luaL_newmetatable(L0, INST_MT);
    lua_pushcfunction(L0, inst_index, "__index");
    lua_setfield(L0, -2, "__index");
    lua_pushcfunction(L0, inst_newindex, "__newindex");
    lua_setfield(L0, -2, "__newindex");
    lua_pushcfunction(L0, inst_tostring, "__tostring");
    lua_setfield(L0, -2, "__tostring");
    lua_pushstring(L0, "Instance");
    lua_setfield(L0, -2, "__type");
    lua_pop(L0, 1);

    luaL_newmetatable(L0, SIGNAL_MT);
    lua_pushcfunction(L0, signal_index, "__index");
    lua_setfield(L0, -2, "__index");
    lua_pushstring(L0, "RBXScriptSignal");
    lua_setfield(L0, -2, "__type");
    lua_pop(L0, 1);

    luaL_newmetatable(L0, CONN_MT);
    lua_pushcfunction(L0, conn_index, "__index");
    lua_setfield(L0, -2, "__index");
    lua_pushstring(L0, "RBXScriptConnection");
    lua_setfield(L0, -2, "__type");
    lua_pop(L0, 1);

    luaL_newmetatable(L0, COLOR_MT);
    lua_pushcfunction(L0, color_index, "__index");
    lua_setfield(L0, -2, "__index");
    lua_pushcfunction(L0, color_newindex, "__newindex");
    lua_setfield(L0, -2, "__newindex");
    lua_pushcfunction(L0, color_eq, "__eq");
    lua_setfield(L0, -2, "__eq");
    lua_pushcfunction(L0, color_tostring, "__tostring");
    lua_setfield(L0, -2, "__tostring");
    lua_pushstring(L0, "Color3");
    lua_setfield(L0, -2, "__type");
    lua_pop(L0, 1);

    lua_newtable(L0);
    enum_cache_ref = lua_ref(L0, -1);
    lua_pop(L0, 1);
    lua_newtable(L0);
    enum_types_ref = lua_ref(L0, -1);
    lua_pop(L0, 1);
    luaL_newmetatable(L0, ENUMITEM_MT);
    lua_pushcfunction(L0, enumitem_index, "__index");
    lua_setfield(L0, -2, "__index");
    lua_pushcfunction(L0, enumitem_tostring, "__tostring");
    lua_setfield(L0, -2, "__tostring");
    lua_pushcfunction(L0, enumitem_eq, "__eq");
    lua_setfield(L0, -2, "__eq");
    lua_pushstring(L0, "EnumItem");
    lua_setfield(L0, -2, "__type");
    lua_pop(L0, 1);
    luaL_newmetatable(L0, ENUM_MT);
    lua_pushcfunction(L0, enumtype_index, "__index");
    lua_setfield(L0, -2, "__index");
    lua_pushcfunction(L0, enumtype_tostring, "__tostring");
    lua_setfield(L0, -2, "__tostring");
    lua_pushstring(L0, "Enum");
    lua_setfield(L0, -2, "__type");
    lua_pop(L0, 1);
    lua_newtable(L0);               // the global Enum: types resolve on first use
    lua_newtable(L0);
    lua_pushcfunction(L0, enum_index, "__index");
    lua_setfield(L0, -2, "__index");
    lua_pushstring(L0, "Enums");
    lua_setfield(L0, -2, "__type");
    lua_pushcfunction(L0, [](lua_State* L) -> int { lua_pushstring(L, "Enums"); return 1; }, "__tostring"); // (tostring(Enum), as Roblox's)
    lua_setfield(L0, -2, "__tostring");
    lua_setmetatable(L0, -2);
    lua_setglobal(L0, "Enum");

    // vector metatable: .X/.Y/.Z are native; Magnitude and Unit here.
    lua_pushvector(L0, 0, 0, 0);
    lua_newtable(L0);
    lua_pushcfunction(L0, vec_index, "__index");
    lua_setfield(L0, -2, "__index");
    lua_setmetatable(L0, -2);
    lua_pop(L0, 1);

    lua_pushcfunction(L0, l_print, "print");
    lua_setglobal(L0, "print");
    lua_pushcfunction(L0, l_warn, "warn");
    lua_setglobal(L0, "warn");
    lua_pushcfunction(L0, l_require_id, "requireId"); lua_setglobal(L0, "__studio_requireId"); // (taken by lib_callbacks.h, then removed)
    lua_pushcfunction(L0, l_require_load, "requireLoad"); lua_setglobal(L0, "__studio_requireLoad");
    lua_pushcfunction(L0, l_time, "time");
    lua_setglobal(L0, "time");
    lua_pushcfunction(L0, l_tick, "tick");
    lua_setglobal(L0, "tick");

    lua_newtable(L0);
    lua_pushcfunction(L0, instance_new, "new");
    lua_setfield(L0, -2, "new");
    lua_pushcfunction(L0, instance_from_existing, "fromExisting");
    lua_setfield(L0, -2, "fromExisting");
    lua_setglobal(L0, "Instance");

    lua_newtable(L0);
    lua_pushcfunction(L0, vec_new, "new");
    lua_setfield(L0, -2, "new");
    lua_pushvector(L0, 0, 0, 0);
    lua_setfield(L0, -2, "zero");
    lua_pushvector(L0, 1, 1, 1);
    lua_setfield(L0, -2, "one");
    lua_pushvector(L0, 1, 0, 0); lua_setfield(L0, -2, "xAxis");
    lua_pushvector(L0, 0, 1, 0); lua_setfield(L0, -2, "yAxis");
    lua_pushvector(L0, 0, 0, 1); lua_setfield(L0, -2, "zAxis");
    lua_setglobal(L0, "Vector3");

    // typeof(Vector3.new()) is "Vector3" in Roblox ("vector" is Luau's native name).
    lua_getglobal(L0, "typeof");
    lua_pushcclosurek(L0, l_typeof, "typeof", 1, nullptr);
    lua_setglobal(L0, "typeof");

    lua_newtable(L0);
    lua_pushcfunction(L0, color_new, "new");
    lua_setfield(L0, -2, "new");
    lua_pushcfunction(L0, color_fromRGB, "fromRGB");
    lua_setfield(L0, -2, "fromRGB");
    lua_pushcfunction(L0, color_fromHSV, "fromHSV");
    lua_setfield(L0, -2, "fromHSV");
    lua_pushcfunction(L0, color_fromHex, "fromHex");
    lua_setfield(L0, -2, "fromHex");
    lua_pushcfunction(L0, color_toHSV, "toHSV");
    lua_setfield(L0, -2, "toHSV");
    lua_setglobal(L0, "Color3");

    register_cframe(L0);
    register_gui_types(L0);
    register_seq_types(L0);
    register_more_types(L0); // after Vector3 and CFrame: it adds to their tables
    register_time_types(L0); // Random, DateTime
    register_int16_types(L0); // Axes, Faces, Vector3int16, Vector2int16, Region3int16
    luaL_newmetatable(L0, TWEENINFO_MT);
    lua_pushcfunction(L0, ti_index, "__index"); lua_setfield(L0, -2, "__index");
    lua_pushcfunction(L0, color_newindex, "__newindex"); lua_setfield(L0, -2, "__newindex");
    lua_pushcfunction(L0, ti_tostring, "__tostring"); lua_setfield(L0, -2, "__tostring");
    lua_pushcfunction(L0, ti_eq, "__eq"); lua_setfield(L0, -2, "__eq");
    lua_pushstring(L0, "TweenInfo"); lua_setfield(L0, -2, "__type");
    lua_pop(L0, 1);
    lua_newtable(L0);
    lua_pushcfunction(L0, ti_new, "new"); lua_setfield(L0, -2, "new");
    lua_setglobal(L0, "TweenInfo");

    lua_newtable(L0);
    lua_pushcfunction(L0, task_wait, "wait");
    lua_setfield(L0, -2, "wait");
    lua_pushcfunction(L0, task_spawn, "spawn");
    lua_setfield(L0, -2, "spawn");
    lua_pushcfunction(L0, task_delay, "delay");
    lua_setfield(L0, -2, "delay");
    lua_pushcfunction(L0, task_cancel, "cancel");
    lua_setfield(L0, -2, "cancel");
    lua_pushcfunction(L0, task_defer, "defer");
    lua_setfield(L0, -2, "defer");
    lua_setglobal(L0, "task");
    // Roblox's legacy globals: wait, delay and spawn (g_wait, g_delay, g_spawn: at least 29 ms, their documented values).
    lua_pushcfunction(L0, g_wait, "wait");
    lua_setglobal(L0, "wait");
    lua_pushcfunction(L0, g_delay, "delay");
    lua_setglobal(L0, "delay");
    lua_pushcfunction(L0, g_spawn, "spawn");
    lua_setglobal(L0, "spawn");
    // ypcall: Roblox's old name for pcall (yields were once only allowed in it); elapsedTime(): seconds since the page
    // started ("since the current instance of Roblox was started"; deprecated).
    lua_getglobal(L0, "pcall"); lua_setglobal(L0, "ypcall");
    lua_pushcfunction(L0, l_elapsedTime, "elapsedTime");
    lua_setglobal(L0, "elapsedTime");
    lua_pushcfunction(L0, l_collectgarbage, "collectgarbage"); lua_setglobal(L0, "collectgarbage");
    lua_pushcfunction(L0, l_printidentity, "printidentity"); lua_setglobal(L0, "printidentity");
    lua_pushcfunction(L0, l_version, "version"); lua_setglobal(L0, "version");
    lua_getglobal(L0, "debug");
    lua_pushcfunction(L0, l_profilebegin, "profilebegin"); lua_setfield(L0, -2, "profilebegin");
    lua_pushcfunction(L0, l_profileend, "profileend"); lua_setfield(L0, -2, "profileend");
    lua_pushcfunction(L0, l_setmemorycategory, "setmemorycategory"); lua_setfield(L0, -2, "setmemorycategory");
    lua_pushcfunction(L0, l_resetmemorycategory, "resetmemorycategory"); lua_setfield(L0, -2, "resetmemorycategory");
    lua_pop(L0, 1);
    register_more_globals(L0); // debug.getmemorycategory, utf8 normalising and graphemes, buffer vectors (more_globals.h)
    lua_pushcfunction(L0, l_studio_compile, "compile"); lua_setglobal(L0, "__studio_compile"); // (taken by lib_callbacks.h, then removed)

    push_instance(L0, js_global("game"));
    lua_setglobal(L0, "game");
    push_instance(L0, js_global("workspace"));
    lua_setglobal(L0, "workspace");
    // UserSettings(): the player's settings (UserGameSettings), outside the game tree.
    lua_pushcfunction(L0, [](lua_State* L) -> int { push_instance(L, js_global("UserSettings")); return 1; }, "UserSettings");
    lua_setglobal(L0, "UserSettings");

    // Instance:WaitForChild(name, timeout?) yields until the child exists (or
    // the timeout passes, returning nil), warning after 5 s without a timeout.
    static const char* WAITFORCHILD = R"(
return function(self, name, timeout)
  local c = self:FindFirstChild(name)
  if c then return c end
  local thread = coroutine.running()
  local done = false
  local conn
  conn = self.ChildAdded:Connect(function(child)
    if not done and child.Name == name then done = true conn:Disconnect() task.spawn(thread, child) end
  end)
  local warning
  if timeout then
    local timer
    timer = task.delay(timeout, function() if not done then done = true conn:Disconnect() task.spawn(thread, nil) end end)
    warning = timer -- cancelled below once the child arrives
  else
    warning = task.delay(5, function()
      if not done then warn("Infinite yield possible on '" .. self:GetFullName() .. ':WaitForChild("' .. name .. '")' .. "'") end
    end)
  end
  local child = coroutine.yield()
  if warning then task.cancel(warning) end
  return child
end)";
    size_t wlen;
    char* wbc = luau_compile(WAITFORCHILD, strlen(WAITFORCHILD), nullptr, &wlen);
    if (luau_load(L0, "=WaitForChild", wbc, wlen, 0) != 0) js_print(lua_tostring(L0, -1), 2);
    free(wbc);
    if (lua_pcall(L0, 0, 1, 0) != LUA_OK) { js_print(lua_tostring(L0, -1), 2); lua_pop(L0, 1); lua_pushnil(L0); }
    waitforchild_ref = lua_ref(L0, -1);
    lua_pop(L0, 1);

    // Ray, RaycastParams, RaycastResult and WorldRoot:Raycast (lib_raycast.h).
    {
        size_t rlen;
        static const char* libMutable[] = { "typeof", "game", "Game", "workspace", "Workspace", "script", "plugin", "shared", "_G", nullptr }; // typeof is overridden: don't inline the builtin
        lua_CompileOptions lopts = {};
        lopts.optimizationLevel = 1; lopts.debugLevel = 1; lopts.mutableGlobals = libMutable;
        char* rbc = luau_compile(RAYCAST_LIB, strlen(RAYCAST_LIB), &lopts, &rlen);
        if (luau_load(L0, "=RaycastLib", rbc, rlen, 0) != 0) js_print(lua_tostring(L0, -1), 2);
        free(rbc);
        if (lua_pcall(L0, 0, 1, 0) != LUA_OK) { js_print(lua_tostring(L0, -1), 2); lua_pop(L0, 1); lua_newtable(L0); }
        lua_getfield(L0, -1, "Raycast"); raycast_ref = lua_ref(L0, -1); lua_pop(L0, 1);
        lua_getfield(L0, -1, "ViewportPointToRay"); vp2ray_ref = lua_ref(L0, -1); lua_pop(L0, 1);
        lua_getfield(L0, -1, "UnitRay"); unitray_ref = lua_ref(L0, -1); lua_pop(L0, 1);
        lua_getfield(L0, -1, "ScreenPointToRay"); sp2ray_ref = lua_ref(L0, -1); lua_pop(L0, 1);
        lua_getfield(L0, -1, "Ray"); lua_setglobal(L0, "Ray");
        lua_getfield(L0, -1, "RaycastParams"); lua_setglobal(L0, "RaycastParams");
        lua_getfield(L0, -1, "Content"); lua_setglobal(L0, "Content");
        lua_getfield(L0, -1, "InstanceHandle"); lua_setglobal(L0, "InstanceHandle");
        lua_getfield(L0, -1, "User"); lua_setglobal(L0, "User");
        lua_getfield(L0, -1, "Path2DControlPoint"); lua_setglobal(L0, "Path2DControlPoint");
        lua_getfield(L0, -1, "FloatCurveKey"); lua_setglobal(L0, "FloatCurveKey");
        lua_getfield(L0, -1, "RotationCurveKey"); lua_setglobal(L0, "RotationCurveKey");
        lua_getfield(L0, -1, "ValueCurveKey"); lua_setglobal(L0, "ValueCurveKey");
        lua_getfield(L0, -1, "SharedTable"); lua_setglobal(L0, "SharedTable");
        lua_getfield(L0, -1, "GetWaypoints"); getwaypoints_ref = lua_ref(L0, -1); lua_pop(L0, 1);
        lua_getfield(L0, -1, "PathWaypoint"); lua_setglobal(L0, "PathWaypoint");
        lua_getfield(L0, -1, "OverlapParams"); lua_setglobal(L0, "OverlapParams");
        raycast_lib_ref = lua_ref(L0, -1); // (its spatial queries join the Luau-written methods below)
        lua_pop(L0, 1);
    }
    // Callback members and their callers (lib_callbacks.h).
    {
        size_t clen;
        static const char* libMutable[] = { "typeof", "game", "Game", "workspace", "Workspace", "script", "plugin", "shared", "_G", nullptr };
        lua_CompileOptions copts = {};
        copts.optimizationLevel = 1; copts.debugLevel = 1; copts.mutableGlobals = libMutable;
        std::string cbsrc = std::string(CALLBACK_LIB) + CHAT_LIB + SERIALIZE_LIB + TEST_LIB + "\nreturn lib\n"; // (the chat, lib_chat.h, shares its callbacks; lib_serialize.h and lib_test.h its member check)
        char* cbc = luau_compile(cbsrc.c_str(), cbsrc.size(), &copts, &clen);
        if (luau_load(L0, "=CallbackLib", cbc, clen, 0) != 0) js_print(lua_tostring(L0, -1), 2);
        free(cbc);
        if (lua_pcall(L0, 0, 1, 0) != LUA_OK) { js_print(lua_tostring(L0, -1), 2); lua_pop(L0, 1); lua_newtable(L0); }
        // The raycast lib's spatial queries become methods too (looked up by name in `methods`).
        lua_getfield(L0, -1, "methods");
        for (const char* k : { "GetPartBoundsInBox", "GetPartBoundsInRadius", "GetPartsInPart", "Blockcast", "Spherecast", "Shapecast", "FindPartOnRay", "FindPartOnRayWithIgnoreList", "FindPartOnRayWithWhitelist", "findPartOnRay", "FindPartsInRegion3", "FindPartsInRegion3WithIgnoreList", "FindPartsInRegion3WithWhiteList", "findPartsInRegion3", "IsRegion3Empty", "IsRegion3EmptyWithIgnoreList" }) { lua_getref(L0, raycast_lib_ref); lua_getfield(L0, -1, k); lua_remove(L0, -2); lua_setfield(L0, -2, k); }
        lua_pop(L0, 1);
        // task.synchronize / desynchronize (Parallel Luau) are written in Luau (lib_callbacks.h): they need the calling script.
        lua_getglobal(L0, "task");
        for (const char* k : { "synchronize", "desynchronize" }) { lua_getfield(L0, -2, k); lua_setfield(L0, -2, k); }
        lua_pop(L0, 1);
        // loadstring (needs the calling script) and stats(), written there too.
        for (const char* k : { "loadstring", "stats", "require" }) { lua_getfield(L0, -1, k); lua_setglobal(L0, k); }
        for (const char* k : { "__studio_compile", "__studio_requireId", "__studio_requireLoad" }) { lua_pushnil(L0); lua_setglobal(L0, k); }
        callbacks_ref = lua_ref(L0, -1);
        lua_pop(L0, 1);
    }

    // Lock the shared metatables (as Roblox does), so one script can't
    // rewrite Instance, Color3 or EnumItem behaviour for every script.
    auto lock = [](int idx) {
        lua_pushstring(L0, "The metatable is locked");
        lua_setfield(L0, idx < 0 ? idx - 1 : idx, "__metatable");
        lua_setreadonly(L0, idx, true);
    };
    for (const char* mt : { INST_MT, SIGNAL_MT, CONN_MT, COLOR_MT, ENUMITEM_MT, ENUM_MT, CFRAME_MT, TWEENINFO_MT, UDIM_MT, UDIM2_MT, VEC2_MT, BRICKCOLOR_MT, RECT_MT, REGION3_MT, FONT_MT, RANDOM_MT, DATETIME_MT, AXES_MT, FACES_MT, V3I16_MT, V2I16_MT, R3I16_MT }) { luaL_getmetatable(L0, mt); lock(-1); lua_pop(L0, 1); }
    lua_pushvector(L0, 0, 0, 0); lua_getmetatable(L0, -1); lock(-1); lua_pop(L0, 2);
    lua_getglobal(L0, "Enum"); lua_getmetatable(L0, -1); lock(-1); lua_pop(L0, 2);

    // _G and shared: in Roblox, tables every script can write and share (not
    // the globals themselves). The sandbox freezes every global table, so
    // they're unfrozen after it.
    // The deprecated capitalised globals old scripts and free models still use (luau-lsp's Roblox definitions keep
    // them): the same values as their lower-case names.
    static const char* caps[][2] = { { "Game", "game" }, { "Workspace", "workspace" }, { "Wait", "wait" }, { "Delay", "delay" }, { "Spawn", "spawn" }, { "Version", "version" }, { "ElapsedTime", "elapsedTime" }, { "Stats", "stats" } };
    for (auto& c : caps) { lua_getglobal(L0, c[1]); lua_setglobal(L0, c[0]); }
    lua_newtable(L0); lua_setglobal(L0, "_G");
    lua_newtable(L0); lua_setglobal(L0, "shared");
    luaL_sandbox(L0);
    for (const char* g : { "_G", "shared" }) { lua_getglobal(L0, g); lua_setreadonly(L0, -1, false); lua_pop(L0, 1); }
}

// A handler's ref, released when its instance is destroyed (after any queued fires ran).
EMSCRIPTEN_KEEPALIVE void cs_unref(int ref) { lua_unref(L0, ref); }
// A destroyed instance's callbacks go (lib_callbacks.h forget).
EMSCRIPTEN_KEEPALIVE void cs_forget(int h) {
    lua_getref(L0, callbacks_ref); lua_getfield(L0, -1, "forget"); lua_remove(L0, -2);
    push_instance(L0, h);
    if (lua_pcall(L0, 1, 0, 0) != LUA_OK) lua_pop(L0, 1);
}

// Compile and start a script. `run` (> 0): the number JS gave this run of its script (known before its first line runs,
// so the script can stop itself); 0: a run nothing stops. Returns 0, or -1 when it doesn't compile (the error printed).
EMSCRIPTEN_KEEPALIVE int cs_run(const char* chunkname, const char* source, int script_handle, int run) {
    size_t blen;
    // typeof is overridden (Vector3), so the compiler mustn't inline it as a builtin. game, workspace, script and the
    // shared tables are mutable to it too: otherwise Luau folds `workspace.CurrentCamera.CFrame` in a function into a
    // constant read once at load (an import chain resolved through __index), and the function never sees it change.
    static const char* mutableGlobals[] = { "typeof", "game", "Game", "workspace", "Workspace", "script", "plugin", "shared", "_G", nullptr };
    lua_CompileOptions opts = {};
    opts.optimizationLevel = 1;
    opts.debugLevel = 1;
    opts.mutableGlobals = mutableGlobals;
    char* bc = luau_compile(source, strlen(source), &opts, &blen);
    lua_State* T = lua_newthread(L0);
    int tref = lua_ref(L0, -1);
    lua_pop(L0, 1);
    luaL_sandboxthread(T);
    if (script_handle > 0) {
        push_instance(T, script_handle);
        lua_setglobal(T, "script");
    }
    if (run > 0) {
        lua_getref(T, runs_ref);
        lua_pushvalue(T, LUA_GLOBALSINDEX);
        lua_pushinteger(T, run);
        lua_rawset(T, -3);
        lua_pop(T, 1);
    }
    int st = luau_load(T, chunkname, bc, blen, 0);
    free(bc);
    if (st != 0) {
        js_print(lua_tostring(T, -1), 2);
        lua_unref(L0, tref);
        return -1;
    }
    resume(T, tref, 0);
    return 0;
}

// Compile `source` without running it: "" if it compiles, else the compiler's message
// (":<line>: <text>"), for the editor's script editor. Same options as cs_run.
EMSCRIPTEN_KEEPALIVE const char* cs_check(const char* source) {
    static std::string err;
    size_t blen;
    static const char* mutableGlobals[] = { "typeof", "game", "Game", "workspace", "Workspace", "script", "plugin", "shared", "_G", nullptr };
    lua_CompileOptions opts = {};
    opts.optimizationLevel = 1;
    opts.debugLevel = 1;
    opts.mutableGlobals = mutableGlobals;
    char* bc = luau_compile(source, strlen(source), &opts, &blen);
    err = (blen > 0 && bc[0] == 0) ? std::string(bc + 1, blen - 1) : std::string();
    free(bc);
    return err.c_str();
}

// Advance the scheduler to time t (seconds): resume every due task.wait.
EMSCRIPTEN_KEEPALIVE void cs_step(double t) {
    now_s = t;
    std::vector<Waiter> due;
    for (size_t i = 0; i < waiters.size();) {
        if (waiters[i].wake <= t) { due.push_back(waiters[i]); waiters.erase(waiters.begin() + i); }
        else i++;
    }
    for (auto& w : due) {
        lua_getref(L0, w.thread_ref);
        lua_State* T = lua_tothread(L0, -1);
        bool gone = stopped(L0, -1);
        lua_pop(L0, 1);
        if (gone) { lua_unref(L0, w.thread_ref); continue; } // its script's run stopped
        if (w.legacy == 2) { lua_pushnumber(T, t - w.called); lua_pushnumber(T, js_elapsed()); resume(T, w.thread_ref, 2); continue; } // (spawn's and delay's arguments)
        if (w.since < 0) { resume(T, w.thread_ref, w.nargs); continue; }
        lua_pushnumber(T, t - w.since);
        if (w.legacy == 1) { lua_pushnumber(T, js_elapsed()); resume(T, w.thread_ref, 2); continue; } // (wait's two values)
        resume(T, w.thread_ref, 1);
    }
}

// Fire a connection: JS has filled `args` (via the same channel) and calls
// cs_fire(ref, n). ref > 0: a handler function (runs in a new thread);
// ref < 0: a thread waiting in Signal:Wait() (resumed once).
static void push_js_args(lua_State* T, int n) {
    for (int i = 0, c = 0; i < n; i++) c = push_ret(T, c, 0, "");
}

// Returns 1 when the handler belongs to a stopped run: it didn't run, and JS ends its connection (and releases the ref).
EMSCRIPTEN_KEEPALIVE int cs_fire(int ref, int n) {
    if (ref > 0) {
        lua_getref(L0, ref);
        bool gone = stopped(L0, -1);
        lua_pop(L0, 1);
        if (gone) return 1;
        int tref;
        lua_State* T = new_thread_with(ref, tref);
        // The handler's thread takes the function's environment: its errors name the script (ScriptContext.Error), and
        // what it starts or yields belongs to the script's run.
        lua_getfenv(T, -1);
        if (lua_istable(T, -1)) lua_replace(T, LUA_GLOBALSINDEX); else lua_pop(T, 1);
        push_js_args(T, n);
        resume(T, tref, n);
    } else {
        lua_getref(L0, -ref);
        lua_State* T = lua_tothread(L0, -1);
        bool gone = stopped(L0, -1);
        lua_pop(L0, 1);
        if (gone) { lua_unref(L0, -ref); return 0; } // a Signal:Wait of a stopped run: never resumed
        push_js_args(T, n);
        resume(T, -ref, n);
    }
    return 0;
}

// Stop a script's run: its waiting threads go now; its handlers, as JS ends their connections (cs_run_of) or when they
// would next run.
EMSCRIPTEN_KEEPALIVE void cs_stop(int run) {
    if (run <= 0) return;
    dead_runs.insert(run);
    auto drop = [&](auto& list) {
        for (size_t i = 0; i < list.size();) {
            lua_getref(L0, list[i].thread_ref);
            bool gone = stopped(L0, -1);
            lua_pop(L0, 1);
            if (gone) { lua_unref(L0, list[i].thread_ref); list.erase(list.begin() + i); }
            else i++;
        }
    };
    drop(waiters); drop(deferq);
}
// The run a handler (ref > 0) or a waiting thread (ref < 0) belongs to; 0 for none.
EMSCRIPTEN_KEEPALIVE int cs_run_of(int ref) {
    lua_getref(L0, ref < 0 ? -ref : ref);
    int r = run_of(L0, -1);
    lua_pop(L0, 1);
    return r;
}

EMSCRIPTEN_KEEPALIVE int cs_waiting() { return (int)(waiters.size() + deferq.size()); }

// The script timeout in seconds (0 or less: none), as Studio's Script Timeout setting. The interrupt
// costs pure-Luau loops (arithmetic, local calls) about 1.7x in wasm and nothing measurable in loops
// that call the engine; with no timeout it is removed, for full speed.
EMSCRIPTEN_KEEPALIVE void cs_set_timeout(double s) {
    script_timeout_ms = s > 0 ? s * 1000 : INFINITY;
    lua_callbacks(L0)->interrupt = s > 0 ? interrupt_cb : nullptr;
}

} // extern "C"
