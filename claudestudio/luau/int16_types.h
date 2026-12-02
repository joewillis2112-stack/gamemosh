// Small datatypes from creator-docs (datatypes/Axes.yaml, Faces.yaml, Vector3int16.yaml, Vector2int16.yaml,
// Region3int16.yaml), found missing by tools/global-gaps.mjs (2026-12-01). All immutable.
// - Axes.new(...): "up to 6 Enum.Axis or Enum.NormalId values. Each Enum.NormalId is converted to its corresponding
//   axis"; X, Y, Z, and the faces, which "always share the same value" as their axis (Top/Bottom Y, Left/Right X,
//   Front/Back Z). OURS: anything else passed is ignored, as Faces.new does.
// - Faces.new(...): each NormalId passed is true; "Passing values that are not a Enum.NormalId will do nothing; they are
//   ignored silently". Top, Bottom, Left, Right, Back, Front.
// - Vector3int16 / Vector2int16: "Non-integer components are rounded down"; a component outside [-2^15, 2^15)
//   overflows ("32,768 ... will be -32,768"). X, Y (, Z). + - * / with another (the quotient "rounded down"), * and /
//   by a number (the product commutative; the quotient "rounded toward zero"). OURS: the products are truncated, a
//   divisor of 0 gives 0 (UNSURE: Roblox's), every result wraps to 16 bits.
// - Region3int16.new(min, max): Min, Max as passed; no functions or operations.
// tostring: "1, 2, 3" for the vectors; the enabled names, comma-separated, for Axes and Faces (UNSURE: Roblox's form);
// "min; max" for a Region3int16 (OURS).
// Included by binding.cpp after more_types.h (enum_arg, check_ud, fmt_num).
#pragma once

static const char* AXES_MT = "Axes";
static const char* FACES_MT = "Faces";
static const char* V3I16_MT = "Vector3int16";
static const char* V2I16_MT = "Vector2int16";
static const char* R3I16_MT = "Region3int16";
struct AxesV { bool x, y, z; };
struct FacesV { bool f[6]; }; // NormalId order: Right, Top, Back, Left, Bottom, Front
struct V3i { int16_t x, y, z; };
struct V2i { int16_t x, y; };
struct R3i { V3i mn, mx; };
static const char* FACE_NAMES[6] = { "Right", "Top", "Back", "Left", "Bottom", "Front" };

static int16_t wrap16(double v) { if (!std::isfinite(v)) return 0; double m = std::fmod(std::floor(v), 65536.0); if (m < 0) m += 65536; return (int16_t)(uint16_t)(uint32_t)m; }
static int16_t wrap16t(double v) { return wrap16(std::trunc(v)); }
static int face_index(lua_State* L, int i) { // a NormalId at i, as its index, or -1
    EnumItem* e = to_enum(L, i);
    if (!e || strcmp(e->type, "NormalId")) return -1;
    for (int k = 0; k < 6; k++) if (!strcmp(e->name, FACE_NAMES[k])) return k;
    return -1;
}

// ------------------------------------------------------------------ Axes
static int axes_new(lua_State* L) {
    AxesV a = { false, false, false };
    for (int i = 1; i <= lua_gettop(L); i++) {
        EnumItem* e = to_enum(L, i);
        if (!e) continue;
        if (!strcmp(e->type, "Axis")) { if (!strcmp(e->name, "X")) a.x = true; else if (!strcmp(e->name, "Y")) a.y = true; else if (!strcmp(e->name, "Z")) a.z = true; }
        else { int f = face_index(L, i); if (f == 0 || f == 3) a.x = true; else if (f == 1 || f == 4) a.y = true; else if (f == 2 || f == 5) a.z = true; }
    }
    AxesV* u = (AxesV*)lua_newuserdata(L, sizeof(AxesV)); *u = a; luaL_getmetatable(L, AXES_MT); lua_setmetatable(L, -2);
    return 1;
}
static int axes_index(lua_State* L) {
    AxesV* a = check_ud<AxesV>(L, 1, AXES_MT); const char* k = luaL_checkstring(L, 2);
    if (!strcmp(k, "X") || !strcmp(k, "Left") || !strcmp(k, "Right")) { lua_pushboolean(L, a->x); return 1; }
    if (!strcmp(k, "Y") || !strcmp(k, "Top") || !strcmp(k, "Bottom")) { lua_pushboolean(L, a->y); return 1; }
    if (!strcmp(k, "Z") || !strcmp(k, "Back") || !strcmp(k, "Front")) { lua_pushboolean(L, a->z); return 1; }
    luaL_error(L, "%s is not a valid member of Axes", k); return 0;
}
static int axes_eq(lua_State* L) { AxesV* a = to_ud<AxesV>(L, 1, AXES_MT); AxesV* b = to_ud<AxesV>(L, 2, AXES_MT); lua_pushboolean(L, a && b && a->x == b->x && a->y == b->y && a->z == b->z); return 1; }
static int axes_tostring(lua_State* L) {
    AxesV* a = check_ud<AxesV>(L, 1, AXES_MT); std::string s;
    auto add = [&](bool on, const char* n) { if (on) { if (!s.empty()) s += ", "; s += n; } };
    add(a->x, "X"); add(a->y, "Y"); add(a->z, "Z");
    lua_pushstring(L, s.c_str()); return 1;
}

// ------------------------------------------------------------------ Faces
static int faces_new(lua_State* L) {
    FacesV f = {};
    for (int i = 1; i <= lua_gettop(L); i++) { int k = face_index(L, i); if (k >= 0) f.f[k] = true; }
    FacesV* u = (FacesV*)lua_newuserdata(L, sizeof(FacesV)); *u = f; luaL_getmetatable(L, FACES_MT); lua_setmetatable(L, -2);
    return 1;
}
static int faces_index(lua_State* L) {
    FacesV* f = check_ud<FacesV>(L, 1, FACES_MT); const char* k = luaL_checkstring(L, 2);
    for (int i = 0; i < 6; i++) if (!strcmp(k, FACE_NAMES[i])) { lua_pushboolean(L, f->f[i]); return 1; }
    luaL_error(L, "%s is not a valid member of Faces", k); return 0;
}
static int faces_eq(lua_State* L) { FacesV* a = to_ud<FacesV>(L, 1, FACES_MT); FacesV* b = to_ud<FacesV>(L, 2, FACES_MT); lua_pushboolean(L, a && b && !memcmp(a->f, b->f, sizeof a->f)); return 1; }
static int faces_tostring(lua_State* L) {
    FacesV* f = check_ud<FacesV>(L, 1, FACES_MT); std::string s;
    static const int ORDER[6] = { 1, 4, 3, 0, 2, 5 }; // Top, Bottom, Left, Right, Back, Front (the docs' order)
    for (int i : ORDER) if (f->f[i]) { if (!s.empty()) s += ", "; s += FACE_NAMES[i]; }
    lua_pushstring(L, s.c_str()); return 1;
}

// ------------------------------------------------------------------ Vector3int16, Vector2int16
static void push_v3i(lua_State* L, int16_t x, int16_t y, int16_t z) { V3i* v = (V3i*)lua_newuserdata(L, sizeof(V3i)); v->x = x; v->y = y; v->z = z; luaL_getmetatable(L, V3I16_MT); lua_setmetatable(L, -2); }
static void push_v2i(lua_State* L, int16_t x, int16_t y) { V2i* v = (V2i*)lua_newuserdata(L, sizeof(V2i)); v->x = x; v->y = y; luaL_getmetatable(L, V2I16_MT); lua_setmetatable(L, -2); }
static int v3i_new(lua_State* L) { push_v3i(L, wrap16(luaL_optnumber(L, 1, 0)), wrap16(luaL_optnumber(L, 2, 0)), wrap16(luaL_optnumber(L, 3, 0))); return 1; }
static int v2i_new(lua_State* L) { push_v2i(L, wrap16(luaL_optnumber(L, 1, 0)), wrap16(luaL_optnumber(L, 2, 0))); return 1; }
static int v3i_index(lua_State* L) {
    V3i* v = check_ud<V3i>(L, 1, V3I16_MT); const char* k = luaL_checkstring(L, 2);
    if (!strcmp(k, "X")) { lua_pushnumber(L, v->x); return 1; }
    if (!strcmp(k, "Y")) { lua_pushnumber(L, v->y); return 1; }
    if (!strcmp(k, "Z")) { lua_pushnumber(L, v->z); return 1; }
    luaL_error(L, "%s is not a valid member of Vector3int16", k); return 0;
}
static int v2i_index(lua_State* L) {
    V2i* v = check_ud<V2i>(L, 1, V2I16_MT); const char* k = luaL_checkstring(L, 2);
    if (!strcmp(k, "X")) { lua_pushnumber(L, v->x); return 1; }
    if (!strcmp(k, "Y")) { lua_pushnumber(L, v->y); return 1; }
    luaL_error(L, "%s is not a valid member of Vector2int16", k); return 0;
}
// One operation, component by component: op 0 +, 1 -, 2 *, 3 / (a vector's quotient rounded down, a number's toward 0).
static double int_op(int op, double a, double b, bool byNumber) {
    switch (op) {
    case 0: return a + b;
    case 1: return a - b;
    case 2: return std::trunc(a * b);
    default: if (b == 0) return 0; return byNumber ? std::trunc(a / b) : std::floor(a / b);
    }
}
template <int OP> static int v3i_arith(lua_State* L) {
    static const char* NAMES[4] = { "add", "sub", "mul", "div" };
    V3i* a = to_ud<V3i>(L, 1, V3I16_MT); V3i* b = to_ud<V3i>(L, 2, V3I16_MT);
    if (a && b) { push_v3i(L, wrap16(int_op(OP, a->x, b->x, false)), wrap16(int_op(OP, a->y, b->y, false)), wrap16(int_op(OP, a->z, b->z, false))); return 1; }
    if (OP >= 2 && a && lua_isnumber(L, 2)) { double n = lua_tonumber(L, 2); push_v3i(L, wrap16(int_op(OP, a->x, n, true)), wrap16(int_op(OP, a->y, n, true)), wrap16(int_op(OP, a->z, n, true))); return 1; }
    if (OP == 2 && b && lua_isnumber(L, 1)) { double n = lua_tonumber(L, 1); push_v3i(L, wrap16(int_op(2, b->x, n, true)), wrap16(int_op(2, b->y, n, true)), wrap16(int_op(2, b->z, n, true))); return 1; }
    luaL_error(L, "attempt to perform arithmetic (%s) on %s and %s", NAMES[OP], luaL_typename(L, 1), luaL_typename(L, 2)); return 0;
}
template <int OP> static int v2i_arith(lua_State* L) {
    static const char* NAMES[4] = { "add", "sub", "mul", "div" };
    V2i* a = to_ud<V2i>(L, 1, V2I16_MT); V2i* b = to_ud<V2i>(L, 2, V2I16_MT);
    if (a && b) { push_v2i(L, wrap16(int_op(OP, a->x, b->x, false)), wrap16(int_op(OP, a->y, b->y, false))); return 1; }
    if (OP >= 2 && a && lua_isnumber(L, 2)) { double n = lua_tonumber(L, 2); push_v2i(L, wrap16(int_op(OP, a->x, n, true)), wrap16(int_op(OP, a->y, n, true))); return 1; }
    if (OP == 2 && b && lua_isnumber(L, 1)) { double n = lua_tonumber(L, 1); push_v2i(L, wrap16(int_op(2, b->x, n, true)), wrap16(int_op(2, b->y, n, true))); return 1; }
    luaL_error(L, "attempt to perform arithmetic (%s) on %s and %s", NAMES[OP], luaL_typename(L, 1), luaL_typename(L, 2)); return 0;
}
static int v3i_eq(lua_State* L) { V3i* a = to_ud<V3i>(L, 1, V3I16_MT); V3i* b = to_ud<V3i>(L, 2, V3I16_MT); lua_pushboolean(L, a && b && a->x == b->x && a->y == b->y && a->z == b->z); return 1; }
static int v2i_eq(lua_State* L) { V2i* a = to_ud<V2i>(L, 1, V2I16_MT); V2i* b = to_ud<V2i>(L, 2, V2I16_MT); lua_pushboolean(L, a && b && a->x == b->x && a->y == b->y); return 1; }
static std::string v3i_str(const V3i* v) { return std::to_string(v->x) + ", " + std::to_string(v->y) + ", " + std::to_string(v->z); }
static int v3i_tostring(lua_State* L) { lua_pushstring(L, v3i_str(check_ud<V3i>(L, 1, V3I16_MT)).c_str()); return 1; }
static int v2i_tostring(lua_State* L) { V2i* v = check_ud<V2i>(L, 1, V2I16_MT); std::string s = std::to_string(v->x) + ", " + std::to_string(v->y); lua_pushstring(L, s.c_str()); return 1; }

// ------------------------------------------------------------------ Region3int16
static int r3i_new(lua_State* L) {
    R3i r = {};
    if (lua_gettop(L) > 0) { r.mn = *check_ud<V3i>(L, 1, V3I16_MT); r.mx = *check_ud<V3i>(L, 2, V3I16_MT); }
    R3i* u = (R3i*)lua_newuserdata(L, sizeof(R3i)); *u = r; luaL_getmetatable(L, R3I16_MT); lua_setmetatable(L, -2);
    return 1;
}
static int r3i_index(lua_State* L) {
    R3i* r = check_ud<R3i>(L, 1, R3I16_MT); const char* k = luaL_checkstring(L, 2);
    if (!strcmp(k, "Min")) { push_v3i(L, r->mn.x, r->mn.y, r->mn.z); return 1; }
    if (!strcmp(k, "Max")) { push_v3i(L, r->mx.x, r->mx.y, r->mx.z); return 1; }
    luaL_error(L, "%s is not a valid member of Region3int16", k); return 0;
}
static int r3i_eq(lua_State* L) { R3i* a = to_ud<R3i>(L, 1, R3I16_MT); R3i* b = to_ud<R3i>(L, 2, R3I16_MT); lua_pushboolean(L, a && b && !memcmp(a, b, sizeof *a)); return 1; }
static int r3i_tostring(lua_State* L) { R3i* r = check_ud<R3i>(L, 1, R3I16_MT); std::string s = v3i_str(&r->mn) + "; " + v3i_str(&r->mx); lua_pushstring(L, s.c_str()); return 1; }

static void register_int16_types(lua_State* L) {
    struct MM { const char* k; lua_CFunction f; };
    auto meta = [&](const char* name, std::initializer_list<MM> mm) {
        luaL_newmetatable(L, name);
        for (auto& e : mm) { lua_pushcfunction(L, e.f, e.k); lua_setfield(L, -2, e.k); }
        lua_pushstring(L, name); lua_setfield(L, -2, "__type");
        lua_pop(L, 1);
    };
    meta(AXES_MT, { { "__index", axes_index }, { "__newindex", ro_newindex }, { "__eq", axes_eq }, { "__tostring", axes_tostring } });
    meta(FACES_MT, { { "__index", faces_index }, { "__newindex", ro_newindex }, { "__eq", faces_eq }, { "__tostring", faces_tostring } });
    meta(V3I16_MT, { { "__index", v3i_index }, { "__newindex", ro_newindex }, { "__eq", v3i_eq }, { "__tostring", v3i_tostring },
                     { "__add", v3i_arith<0> }, { "__sub", v3i_arith<1> }, { "__mul", v3i_arith<2> }, { "__div", v3i_arith<3> } });
    meta(V2I16_MT, { { "__index", v2i_index }, { "__newindex", ro_newindex }, { "__eq", v2i_eq }, { "__tostring", v2i_tostring },
                     { "__add", v2i_arith<0> }, { "__sub", v2i_arith<1> }, { "__mul", v2i_arith<2> }, { "__div", v2i_arith<3> } });
    meta(R3I16_MT, { { "__index", r3i_index }, { "__newindex", ro_newindex }, { "__eq", r3i_eq }, { "__tostring", r3i_tostring } });
    auto global = [&](const char* name, lua_CFunction f) { lua_newtable(L); lua_pushcfunction(L, f, "new"); lua_setfield(L, -2, "new"); lua_setglobal(L, name); };
    global("Axes", axes_new); global("Faces", faces_new); global("Vector3int16", v3i_new); global("Vector2int16", v2i_new); global("Region3int16", r3i_new);
}
