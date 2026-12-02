// Random and DateTime, Roblox's datatypes (creator-docs datatypes/Random.yaml, DateTime.yaml). Included by binding.cpp
// after more_types.h; neither crosses to the engine.
// - Random: new(seed?) ("round it down to the nearest integer"; no seed: "an internal entropy source"), NextInteger(min,
//   max) (both "truncated toward zero", swapped when min > max, inclusive), NextNumber() / NextNumber(min, max)
//   (inclusive), NextUnitVector ("uniformly distributed over the unit sphere"), Shuffle(tb) (a Fisher-Yates shuffle of the
//   array part by NextInteger, raw: "No metamethods of tb are invoked"; nil holes are an error), Clone (the same state,
//   advancing independently). The generator is Luau's own math.random's, PCG32 (VM/src/lmathlib.cpp): UNSURE that
//   Roblox's Random draws the same sequence for a seed (the page doesn't say).
// - DateTime: a moment as UnixTimestampMillis ("approximately years 1400-9999"; outside, an error, OURS). now,
//   fromUnixTimestamp, fromUnixTimestampMillis, fromUniversalTime / fromLocalTime (invalid date units are an error; time
//   units roll over; non-integers "rounded down"; omitted values the lowest, the year 1970), fromIsoDate (nil when it
//   doesn't parse); UnixTimestamp, UnixTimestampMillis; ToUniversalTime / ToLocalTime (Year, Month, Day, Hour, Minute,
//   Second, Millisecond), ToIsoDate ("2020-01-02T10:30:45Z"; OURS: ".sss" before the Z when the milliseconds aren't 0,
//   so it round-trips as the page says it does), FormatUniversalTime / FormatLocalTime(format, locale) with the page's
//   composite (LT, LTS, L, l, LL, ll, LLL, lll, LLLL, llll) and elemental tokens, en-us's words and orders (OURS: other
//   locales use en-us's; "[text]" is kept as is, UNSURE). Equal when their UnixTimestampMillis are; tostring gives that
//   integer (UNSURE: the page says "the stored timestamp integer"). Local time is the page's (its time zone, via Date).
#pragma once

static const char* RANDOM_MT = "Random";
static const char* DATETIME_MT = "DateTime";
struct Rng { uint64_t s; };
struct DT { double ms; }; // UnixTimestampMillis (an integer, exact in a double)

// ------------------------------------------------------------------ Random
static uint32_t pcg32_next(uint64_t* s) {
    uint64_t old = *s;
    *s = old * 6364136223846793005ULL + (105 | 1);
    uint32_t x = uint32_t(((old >> 18u) ^ old) >> 27u), rot = uint32_t(old >> 59u);
    return (x >> rot) | (x << ((-int32_t(rot)) & 31));
}
static void pcg32_init(uint64_t* s, uint64_t seed) { *s = 0; pcg32_next(s); *s += seed; pcg32_next(s); }
static double rng_unit(Rng* r) { uint64_t lo = pcg32_next(&r->s), hi = pcg32_next(&r->s); return std::ldexp(double(lo | (hi << 32)), -64); }
static void push_rng(lua_State* L, uint64_t s) { Rng* r = (Rng*)lua_newuserdata(L, sizeof(Rng)); r->s = s; luaL_getmetatable(L, RANDOM_MT); lua_setmetatable(L, -2); }
static int rng_new(lua_State* L) {
    uint64_t s, seed;
    if (lua_isnoneornil(L, 1)) seed = uint64_t(emscripten_random() * 4294967296.0) ^ (uint64_t(emscripten_random() * 4294967296.0) << 32);
    else { double d = std::floor(luaL_checknumber(L, 1)); if (!(std::fabs(d) <= 9007199254740991.0)) luaL_error(L, "Random.new: the seed must be within [-9007199254740991, 9007199254740991]"); seed = uint64_t(int64_t(d)); }
    pcg32_init(&s, seed);
    push_rng(L, s); return 1;
}
static double rng_int(Rng* r, double lo, double hi) {
    double span = hi - lo;
    if (span < 4294967296.0) return lo + double((uint64_t(span + 1) * pcg32_next(&r->s)) >> 32);
    double v = lo + std::floor(rng_unit(r) * (span + 1));
    return v > hi ? hi : v;
}
static int rng_nextInteger(lua_State* L) {
    Rng* r = check_ud<Rng>(L, 1, RANDOM_MT);
    double lo = std::trunc(luaL_checknumber(L, 2)), hi = std::trunc(luaL_checknumber(L, 3));
    if (lo > hi) std::swap(lo, hi);
    lua_pushnumber(L, rng_int(r, lo, hi)); return 1;
}
static int rng_nextNumber(lua_State* L) {
    Rng* r = check_ud<Rng>(L, 1, RANDOM_MT);
    double u = rng_unit(r);
    if (lua_isnoneornil(L, 2) && lua_isnoneornil(L, 3)) { lua_pushnumber(L, u); return 1; }
    double lo = luaL_checknumber(L, 2), hi = luaL_checknumber(L, 3);
    lua_pushnumber(L, lo + (hi - lo) * u); return 1;
}
static int rng_nextUnitVector(lua_State* L) {
    Rng* r = check_ud<Rng>(L, 1, RANDOM_MT);
    double z = 2 * rng_unit(r) - 1, t = 2 * M_PI * rng_unit(r), q = std::sqrt(std::fmax(0.0, 1 - z * z));
    lua_pushvector(L, float(q * std::cos(t)), float(q * std::sin(t)), float(z)); return 1;
}
static int rng_shuffle(lua_State* L) {
    Rng* r = check_ud<Rng>(L, 1, RANDOM_MT);
    luaL_checktype(L, 2, LUA_TTABLE);
    if (lua_getreadonly(L, 2)) luaL_error(L, "attempt to modify a readonly table");
    int n = lua_objlen(L, 2);
    for (int i = 1; i <= n; i++) { lua_rawgeti(L, 2, i); bool hole = lua_isnil(L, -1); lua_pop(L, 1); if (hole) luaL_error(L, "Random:Shuffle: the table's array part has nil holes"); }
    for (int i = n; i >= 2; i--) {
        int j = int(rng_int(r, 1, i));
        if (j == i) continue;
        lua_rawgeti(L, 2, i); lua_rawgeti(L, 2, j);
        lua_rawseti(L, 2, i); lua_rawseti(L, 2, j);
    }
    return 0;
}
static int rng_clone(lua_State* L) { push_rng(L, check_ud<Rng>(L, 1, RANDOM_MT)->s); return 1; }
static int rng_tostring(lua_State* L) { check_ud<Rng>(L, 1, RANDOM_MT); lua_pushstring(L, "Random"); return 1; }

// ------------------------------------------------------------------ DateTime
static const double DT_MIN = -17987443200000.0, DT_MAX = 253402300799999.0;
static void push_dt(lua_State* L, double ms) {
    if (!(ms >= DT_MIN && ms <= DT_MAX)) luaL_error(L, "DateTime: the time is out of range (years 1400 to 9999)");
    DT* d = (DT*)lua_newuserdata(L, sizeof(DT)); d->ms = ms; luaL_getmetatable(L, DATETIME_MT); lua_setmetatable(L, -2);
}
// Days since 1970-01-01 for a proleptic Gregorian date, and back (H. Hinnant's civil calendar algorithms).
static int64_t days_from_civil(int64_t y, int m, int d) {
    y -= m <= 2;
    int64_t era = (y >= 0 ? y : y - 399) / 400;
    int64_t yoe = y - era * 400, doy = (153 * (m + (m > 2 ? -3 : 9)) + 2) / 5 + d - 1, doe = yoe * 365 + yoe / 4 - yoe / 100 + doy;
    return era * 146097 + doe - 719468;
}
static void civil_from_days(int64_t z, int64_t* y, int* m, int* d) {
    z += 719468;
    int64_t era = (z >= 0 ? z : z - 146096) / 146097, doe = z - era * 146097;
    int64_t yoe = (doe - doe / 1460 + doe / 36524 - doe / 146096) / 365, doy = doe - (365 * yoe + yoe / 4 - yoe / 100), mp = (5 * doy + 2) / 153;
    *d = int(doy - (153 * mp + 2) / 5 + 1); *m = int(mp < 10 ? mp + 3 : mp - 9); *y = yoe + era * 400 + (*m <= 2);
}
static bool leap(int64_t y) { return (y % 4 == 0 && y % 100 != 0) || y % 400 == 0; }
static int month_days(int64_t y, int m) { static const int n[] = { 31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31 }; return m == 2 && leap(y) ? 29 : n[m - 1]; }
struct DTParts { int64_t year; int month, day, hour, minute, second, ms, wday, yday; };
static DTParts dt_parts(double ms) {
    int64_t t = int64_t(std::floor(ms)), days = t >= 0 ? t / 86400000 : -((-t + 86399999) / 86400000), rem = t - days * 86400000;
    DTParts p;
    civil_from_days(days, &p.year, &p.month, &p.day);
    p.hour = int(rem / 3600000); p.minute = int(rem / 60000 % 60); p.second = int(rem / 1000 % 60); p.ms = int(rem % 1000);
    p.wday = int(((days % 7) + 11) % 7); // 1970-01-01 was a Thursday (4)
    p.yday = int(days - days_from_civil(p.year, 1, 1) + 1);
    return p;
}
// The page's time zone: minutes east of UTC at that moment (Date's getTimezoneOffset is west).
EM_JS(double, js_tz_offset_ms, (double ms), { return -new Date(ms).getTimezoneOffset() * 60000; });
EM_JS(double, js_now_ms, (), { return Date.now(); });
static double local_to_utc(double naive) { double u = naive - js_tz_offset_ms(naive); return naive - js_tz_offset_ms(u); }
static DT* check_dt(lua_State* L, int i = 1) { return check_ud<DT>(L, i, DATETIME_MT); }
static int dt_now(lua_State* L) { push_dt(L, std::floor(js_now_ms())); return 1; }
static int dt_fromUnix(lua_State* L) { push_dt(L, std::floor(luaL_checknumber(L, 1)) * 1000); return 1; }
static int dt_fromUnixMillis(lua_State* L) { push_dt(L, std::floor(luaL_checknumber(L, 1))); return 1; }
static double dt_compose(lua_State* L, const char* fn) {
    double v[7] = { 1970, 1, 1, 0, 0, 0, 0 };
    for (int i = 0; i < 7; i++) if (!lua_isnoneornil(L, i + 1)) v[i] = std::floor(luaL_checknumber(L, i + 1));
    if (v[0] < 1400 || v[0] > 9999 || v[1] < 1 || v[1] > 12 || v[2] < 1 || v[2] > month_days(int64_t(v[0]), int(v[1]))) luaL_error(L, "DateTime.%s: %g-%g-%g is not a valid date", fn, v[0], v[1], v[2]);
    return double(days_from_civil(int64_t(v[0]), int(v[1]), int(v[2]))) * 86400000 + v[3] * 3600000 + v[4] * 60000 + v[5] * 1000 + v[6];
}
static int dt_fromUniversal(lua_State* L) { push_dt(L, dt_compose(L, "fromUniversalTime")); return 1; }
static int dt_fromLocal(lua_State* L) { push_dt(L, local_to_utc(dt_compose(L, "fromLocalTime"))); return 1; }
// YYYY-MM-DD, then optionally THH:MM[:SS[.fff]], then Z or +HH:MM / -HH:MM (none: UTC).
static int dt_fromIso(lua_State* L) {
    const char* s = luaL_checkstring(L, 1);
    int y, mo, d, h = 0, mi = 0, sec = 0, n = 0;
    if (sscanf(s, "%4d-%2d-%2d%n", &y, &mo, &d, &n) != 3 || n != 10) { lua_pushnil(L); return 1; }
    const char* p = s + n;
    double frac = 0;
    if (*p == 'T' || *p == 't' || *p == ' ') {
        int k = 0;
        if (sscanf(p + 1, "%2d:%2d%n", &h, &mi, &k) != 2 || k != 5) { lua_pushnil(L); return 1; }
        p += 1 + k;
        if (*p == ':') { if (sscanf(p + 1, "%2d%n", &sec, &k) != 1 || k != 2) { lua_pushnil(L); return 1; } p += 3; }
        if (*p == '.' || *p == ',') { double scale = 0.1; p++; if (!isdigit((unsigned char)*p)) { lua_pushnil(L); return 1; } while (isdigit((unsigned char)*p)) { frac += (*p - '0') * scale; scale /= 10; p++; } }
    }
    double off = 0;
    if (*p == 'Z' || *p == 'z') p++;
    else if (*p == '+' || *p == '-') { int oh, om = 0, k = 0; int sign = *p == '-' ? -1 : 1; if (sscanf(p + 1, "%2d:%2d%n", &oh, &om, &k) == 2 && k == 5) p += 6; else if (sscanf(p + 1, "%2d%n", &oh, &k) == 1 && k == 2) p += 3; else { lua_pushnil(L); return 1; } off = sign * (oh * 3600000.0 + om * 60000.0); }
    if (*p || y < 1400 || y > 9999 || mo < 1 || mo > 12 || d < 1 || d > month_days(y, mo) || h > 24 || mi > 59 || sec > 60) { lua_pushnil(L); return 1; }
    double ms = double(days_from_civil(y, mo, d)) * 86400000 + h * 3600000.0 + mi * 60000.0 + sec * 1000.0 + std::floor(frac * 1000 + 0.5) - off;
    if (!(ms >= DT_MIN && ms <= DT_MAX)) { lua_pushnil(L); return 1; }
    push_dt(L, ms); return 1;
}
static void push_parts(lua_State* L, const DTParts& p) {
    lua_createtable(L, 0, 7);
    lua_pushnumber(L, double(p.year)); lua_setfield(L, -2, "Year");
    lua_pushinteger(L, p.month); lua_setfield(L, -2, "Month");
    lua_pushinteger(L, p.day); lua_setfield(L, -2, "Day");
    lua_pushinteger(L, p.hour); lua_setfield(L, -2, "Hour");
    lua_pushinteger(L, p.minute); lua_setfield(L, -2, "Minute");
    lua_pushinteger(L, p.second); lua_setfield(L, -2, "Second");
    lua_pushinteger(L, p.ms); lua_setfield(L, -2, "Millisecond");
}
static int dt_toUniversal(lua_State* L) { push_parts(L, dt_parts(check_dt(L)->ms)); return 1; }
static int dt_toLocal(lua_State* L) { double ms = check_dt(L)->ms; push_parts(L, dt_parts(ms + js_tz_offset_ms(ms))); return 1; }
static int dt_toIso(lua_State* L) {
    DTParts p = dt_parts(check_dt(L)->ms);
    char b[40];
    if (p.ms) snprintf(b, sizeof b, "%04lld-%02d-%02dT%02d:%02d:%02d.%03dZ", (long long)p.year, p.month, p.day, p.hour, p.minute, p.second, p.ms);
    else snprintf(b, sizeof b, "%04lld-%02d-%02dT%02d:%02d:%02dZ", (long long)p.year, p.month, p.day, p.hour, p.minute, p.second);
    lua_pushstring(L, b); return 1;
}
// en-us's words and its composite tokens as elemental ones (the page's table).
static const char* const MONTHS[] = { "January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December" };
static const char* const DAYS[] = { "Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday" };
static const char* const COMPOSITE[][2] = { { "LLLL", "dddd, MMMM D, YYYY h:mm A" }, { "llll", "ddd, MMM D, YYYY h:mm A" }, { "LLL", "MMMM D, YYYY h:mm A" }, { "lll", "MMM D, YYYY h:mm A" },
    { "LTS", "h:mm:ss A" }, { "LL", "MMMM D, YYYY" }, { "ll", "MMM D, YYYY" }, { "LT", "h:mm A" }, { "L", "MM/DD/YYYY" }, { "l", "M/D/YYYY" } };
static const char* const ELEMENTAL[] = { "YYYY", "YY", "MMMM", "MMM", "MM", "M", "DDDD", "DDD", "DD", "D", "dddd", "ddd", "dd", "d", "HH", "H", "hh", "h", "mm", "m", "ss", "s", "SSS", "SS", "S", "A", "a" };
static std::string pad(long long v, int w) { char b[24]; snprintf(b, sizeof b, "%0*lld", w, v); return b; }
static void dt_format_into(std::string& out, const char* f, const DTParts& p, bool composite) {
    while (*f) {
        if (*f == '[') { const char* e = strchr(f + 1, ']'); if (e) { out.append(f + 1, e - f - 1); f = e + 1; continue; } }
        bool hit = false;
        if (composite) for (auto& c : COMPOSITE) { size_t n = strlen(c[0]); if (!strncmp(f, c[0], n)) { dt_format_into(out, c[1], p, false); f += n; hit = true; break; } }
        if (hit) continue;
        for (const char* t : ELEMENTAL) {
            size_t n = strlen(t);
            if (strncmp(f, t, n)) continue;
            int h12 = p.hour % 12 == 0 ? 12 : p.hour % 12;
            std::string v;
            if (!strcmp(t, "YYYY")) v = pad(p.year, 4); else if (!strcmp(t, "YY")) v = pad(p.year % 100, 2);
            else if (!strcmp(t, "MMMM")) v = MONTHS[p.month - 1]; else if (!strcmp(t, "MMM")) v = std::string(MONTHS[p.month - 1], 3);
            else if (!strcmp(t, "MM")) v = pad(p.month, 2); else if (!strcmp(t, "M")) v = std::to_string(p.month);
            else if (!strcmp(t, "DDDD")) v = pad(p.yday, 3); else if (!strcmp(t, "DDD")) v = std::to_string(p.yday);
            else if (!strcmp(t, "DD")) v = pad(p.day, 2); else if (!strcmp(t, "D")) v = std::to_string(p.day);
            else if (!strcmp(t, "dddd")) v = DAYS[p.wday]; else if (!strcmp(t, "ddd")) v = std::string(DAYS[p.wday], 3);
            else if (!strcmp(t, "dd")) v = std::string(DAYS[p.wday], 2); else if (!strcmp(t, "d")) v = std::to_string(p.wday);
            else if (!strcmp(t, "HH")) v = pad(p.hour, 2); else if (!strcmp(t, "H")) v = std::to_string(p.hour);
            else if (!strcmp(t, "hh")) v = pad(h12, 2); else if (!strcmp(t, "h")) v = std::to_string(h12);
            else if (!strcmp(t, "mm")) v = pad(p.minute, 2); else if (!strcmp(t, "m")) v = std::to_string(p.minute);
            else if (!strcmp(t, "ss")) v = pad(p.second, 2); else if (!strcmp(t, "s")) v = std::to_string(p.second);
            else if (!strcmp(t, "SSS")) v = pad(p.ms, 3); else if (!strcmp(t, "SS")) v = pad(p.ms / 10, 2); else if (!strcmp(t, "S")) v = std::to_string(p.ms / 100);
            else if (!strcmp(t, "A")) v = p.hour < 12 ? "AM" : "PM"; else if (!strcmp(t, "a")) v = p.hour < 12 ? "am" : "pm";
            out += v; f += n; hit = true; break;
        }
        if (!hit) out += *f++;
    }
}
static int dt_format(lua_State* L, bool local) {
    double ms = check_dt(L)->ms;
    const char* f = luaL_checkstring(L, 2);
    luaL_optstring(L, 3, "en-us"); // (OURS: every locale formats as en-us)
    std::string out;
    dt_format_into(out, f, dt_parts(local ? ms + js_tz_offset_ms(ms) : ms), true);
    lua_pushlstring(L, out.data(), out.size()); return 1;
}
static int dt_formatUniversal(lua_State* L) { return dt_format(L, false); }
static int dt_formatLocal(lua_State* L) { return dt_format(L, true); }
static int dt_index(lua_State* L) {
    DT* d = check_dt(L);
    const char* k = luaL_checkstring(L, 2);
    if (!strcmp(k, "UnixTimestampMillis")) { lua_pushnumber(L, d->ms); return 1; }
    if (!strcmp(k, "UnixTimestamp")) { lua_pushnumber(L, std::floor(d->ms / 1000)); return 1; }
    luaL_getmetatable(L, DATETIME_MT); lua_getfield(L, -1, "__methods"); lua_getfield(L, -1, k);
    if (lua_isfunction(L, -1)) return 1;
    luaL_error(L, "%s is not a valid member of DateTime", k); return 0;
}
static int dt_eq(lua_State* L) { DT* a = to_ud<DT>(L, 1, DATETIME_MT); DT* b = to_ud<DT>(L, 2, DATETIME_MT); lua_pushboolean(L, a && b && a->ms == b->ms); return 1; }
static int dt_tostring(lua_State* L) { char b[32]; snprintf(b, sizeof b, "%.0f", check_dt(L)->ms); lua_pushstring(L, b); return 1; }

static void register_time_types(lua_State* L) {
    struct MM { const char* k; lua_CFunction f; };
    auto fns = [&](std::initializer_list<MM> list) { for (auto& e : list) { lua_pushcfunction(L, e.f, e.k); lua_setfield(L, -2, e.k); } };
    luaL_newmetatable(L, RANDOM_MT);
    lua_newtable(L); fns({ { "NextInteger", rng_nextInteger }, { "NextNumber", rng_nextNumber }, { "NextUnitVector", rng_nextUnitVector }, { "Shuffle", rng_shuffle }, { "Clone", rng_clone } });
    lua_setfield(L, -2, "__index");
    fns({ { "__newindex", ro_newindex }, { "__tostring", rng_tostring } });
    lua_pushstring(L, RANDOM_MT); lua_setfield(L, -2, "__type");
    lua_pop(L, 1);
    luaL_newmetatable(L, DATETIME_MT);
    lua_newtable(L); fns({ { "ToUniversalTime", dt_toUniversal }, { "ToLocalTime", dt_toLocal }, { "ToIsoDate", dt_toIso }, { "FormatUniversalTime", dt_formatUniversal }, { "FormatLocalTime", dt_formatLocal } });
    lua_setfield(L, -2, "__methods");
    fns({ { "__index", dt_index }, { "__newindex", ro_newindex }, { "__eq", dt_eq }, { "__tostring", dt_tostring } });
    lua_pushstring(L, DATETIME_MT); lua_setfield(L, -2, "__type");
    lua_pop(L, 1);
    lua_newtable(L); fns({ { "new", rng_new } }); lua_setglobal(L, "Random");
    lua_newtable(L); fns({ { "now", dt_now }, { "fromUnixTimestamp", dt_fromUnix }, { "fromUnixTimestampMillis", dt_fromUnixMillis }, { "fromUniversalTime", dt_fromUniversal }, { "fromLocalTime", dt_fromLocal }, { "fromIsoDate", dt_fromIso } });
    lua_setglobal(L, "DateTime");
}
