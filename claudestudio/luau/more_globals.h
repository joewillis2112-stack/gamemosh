// Library functions tools/global-gaps.mjs found missing (2026-12-01), from creator-docs libraries/*.yaml:
// - debug.getmemorycategory(): "the name of the current thread's active memory category" (the one setmemorycategory
//   set; OURS: one for every thread, "" until set). debug.dumpcodesize is "only available in the Command Bar in
//   Studio, and raises an error when called from anywhere else": every script here is a game's, so it errors.
// - utf8.nfcnormalize(s) / nfdnormalize(s): Normal Form C / D (the page's String.prototype.normalize).
// - utf8.graphemes(s, i?, j?): "an iterator function that returns the start and end byte positions of each grapheme
//   cluster" in bytes i..j ("Negative values count from the end"), from the page's Intl.Segmenter (code points where
//   it has none).
// - buffer.readvectorf32x2 / x3 and writevectorf32x2 / x3: two or three contiguous float32s as a vector's X, Y (, Z)
//   ("The Z component is not written" by x2; read as 0). Out of range is an error, as buffer's other functions.
// Included by binding.cpp; registered before the sandbox.
#pragma once

EM_JS(char*, js_normalize, (const char* s, int form), {
    return stringToNewUTF8(UTF8ToString(s).normalize(form ? 'NFD' : 'NFC'));
});
// The byte offsets (from 0) where each grapheme cluster of the UTF-8 string starts, comma-separated.
EM_JS(char*, js_grapheme_starts, (const char* s), {
    const str = UTF8ToString(s), enc = new TextEncoder(), out = [];
    const starts = [];
    if (typeof Intl !== 'undefined' && Intl.Segmenter) { for (const g of new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(str)) starts.push(g.index); }
    else { let i = 0; for (const ch of str) { starts.push(i); i += ch.length; } }
    for (const u16 of starts) out.push(enc.encode(str.slice(0, u16)).length);
    return stringToNewUTF8(out.join(','));
});

static int l_getmemorycategory(lua_State* L) { lua_pushstring(L, g_memcat.c_str()); return 1; }
static int l_dumpcodesize(lua_State* L) { luaL_error(L, "debug.dumpcodesize is only available in the Command Bar"); return 0; }
static int l_nfc(lua_State* L) { char* r = js_normalize(luaL_checkstring(L, 1), 0); lua_pushstring(L, r); free(r); return 1; }
static int l_nfd(lua_State* L) { char* r = js_normalize(luaL_checkstring(L, 1), 1); lua_pushstring(L, r); free(r); return 1; }

// utf8.graphemes: the clusters' starts, kept in the iterator's upvalue as a table, with the range's end.
static int graphemes_iter(lua_State* L) {
    int k = (int)lua_tointeger(L, lua_upvalueindex(2)), last = (int)lua_tointeger(L, lua_upvalueindex(3));
    lua_rawgeti(L, lua_upvalueindex(1), k);
    if (lua_isnil(L, -1)) return 0;
    int first = (int)lua_tointeger(L, -1); lua_pop(L, 1);
    lua_rawgeti(L, lua_upvalueindex(1), k + 1);
    int next = lua_isnil(L, -1) ? last + 1 : (int)lua_tointeger(L, -1); lua_pop(L, 1);
    lua_pushinteger(L, k + 1); lua_replace(L, lua_upvalueindex(2));
    lua_pushinteger(L, first); lua_pushinteger(L, next - 1);
    return 2;
}
static int l_graphemes(lua_State* L) {
    size_t len; const char* s = luaL_checklstring(L, 1, &len);
    int n = (int)len;
    int i = (int)luaL_optinteger(L, 2, 1), j = (int)luaL_optinteger(L, 3, -1);
    if (i < 0) i = n + i + 1; if (j < 0) j = n + j + 1;
    if (i < 1) i = 1; if (j > n) j = n;
    lua_createtable(L, 0, 0);
    int m = 0;
    if (i <= j) {
        std::string sub(s + i - 1, j - i + 1);
        char* r = js_grapheme_starts(sub.c_str());
        for (char* p = r; *p;) { long off = strtol(p, &p, 10); lua_pushinteger(L, i + (int)off); lua_rawseti(L, -2, ++m); if (*p == ',') p++; }
        free(r);
    }
    lua_pushinteger(L, 1); lua_pushinteger(L, j);
    lua_pushcclosure(L, graphemes_iter, "graphemes", 3);
    return 1;
}

// buffer vectors.
static float* buffer_at(lua_State* L, int n, const char* name) {
    size_t len; char* b = (char*)luaL_checkbuffer(L, 1, &len);
    double off = luaL_checknumber(L, 2);
    if (off < 0 || off != std::floor(off) || off + 4.0 * n > (double)len) luaL_error(L, "buffer access out of bounds");
    (void)name;
    return (float*)(b + (size_t)off);
}
template <int N> static int l_readvector(lua_State* L) {
    float v[3] = { 0, 0, 0 };
    memcpy(v, buffer_at(L, N, "readvector"), 4 * N);
    lua_pushvector(L, v[0], v[1], v[2]);
    return 1;
}
template <int N> static int l_writevector(lua_State* L) {
    float* at = buffer_at(L, N, "writevector");
    const float* v = luaL_checkvector(L, 3);
    memcpy(at, v, 4 * N);
    return 0;
}

static void register_more_globals(lua_State* L) {
    lua_getglobal(L, "debug");
    lua_pushcfunction(L, l_getmemorycategory, "getmemorycategory"); lua_setfield(L, -2, "getmemorycategory");
    lua_pushcfunction(L, l_dumpcodesize, "dumpcodesize"); lua_setfield(L, -2, "dumpcodesize");
    lua_pop(L, 1);
    lua_getglobal(L, "utf8");
    lua_pushcfunction(L, l_nfc, "nfcnormalize"); lua_setfield(L, -2, "nfcnormalize");
    lua_pushcfunction(L, l_nfd, "nfdnormalize"); lua_setfield(L, -2, "nfdnormalize");
    lua_pushcfunction(L, l_graphemes, "graphemes"); lua_setfield(L, -2, "graphemes");
    lua_pop(L, 1);
    lua_getglobal(L, "buffer");
    lua_pushcfunction(L, l_readvector<2>, "readvectorf32x2"); lua_setfield(L, -2, "readvectorf32x2");
    lua_pushcfunction(L, l_readvector<3>, "readvectorf32x3"); lua_setfield(L, -2, "readvectorf32x3");
    lua_pushcfunction(L, l_writevector<2>, "writevectorf32x2"); lua_setfield(L, -2, "writevectorf32x2");
    lua_pushcfunction(L, l_writevector<3>, "writevectorf32x3"); lua_setfield(L, -2, "writevectorf32x3");
    lua_pop(L, 1);
}

// loadstring's compiler (lib_callbacks.h writes loadstring itself: it needs the calling script). compile(contents,
// chunkname, env): the function, its environment `env`, or nil and the error. A chunk name is shown as Lua shows one
// ([string "..."]); "Roblox's Luau cannot load the compiled bytecode" (it's always compiled from source here).
static int l_studio_compile(lua_State* L) {
    size_t n; const char* src = luaL_checklstring(L, 1, &n);
    const char* name = luaL_optstring(L, 2, src);
    luaL_checktype(L, 3, LUA_TTABLE);
    static const char* mutableGlobals[] = { "typeof", "game", "Game", "workspace", "Workspace", "script", "plugin", "shared", "_G", nullptr };
    lua_CompileOptions opts = {}; opts.optimizationLevel = 1; opts.debugLevel = 1; opts.mutableGlobals = mutableGlobals;
    size_t blen; char* bc = luau_compile(src, n, &opts, &blen);
    int r = luau_load(L, name, bc, blen, 3);
    free(bc);
    if (r != 0) { lua_pushnil(L); lua_insert(L, -2); return 2; }
    return 1;
}
