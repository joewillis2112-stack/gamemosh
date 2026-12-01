# Reading Android games: Unity (IL2CPP, Mono) and Java/Kotlin

Tools installed by `tools/install-rea-tools.sh` (or the `gamemosh-rea` cloud
environment, whose setup script runs it). Which one depends on the APK:

| In the APK | Build | Tool | Section |
|---|---|---|---|
| `lib/*/libil2cpp.so` + `assets/bin/Data/Managed/Metadata/global-metadata.dat` | Unity IL2CPP | Il2CppDumper, then Ghidra | IL2CPP |
| `assets/bin/Data/Managed/Assembly-CSharp.dll` + `libmonobdwgc-2.0.so` | Unity Mono | ILSpy | Mono builds |
| `classes*.dex` only (no Unity files) | Java/Kotlin | JADX | Java and Kotlin apps |

First check which kind of build an APK is: `unzip -l game.apk`. `lib/*/libil2cpp.so`
plus `assets/bin/Data/Managed/Metadata/global-metadata.dat` is IL2CPP (below);
`assets/bin/Data/Managed/Assembly-CSharp.dll` plus `libmonobdwgc-2.0.so` is Mono
(last section).

## IL2CPP

Unity IL2CPP games ship their C# compiled to `libil2cpp.so` with no symbols; the
names live in `global-metadata.dat`. Il2CppDumper reads both and writes
`script.json`. `il2cpp-names.mjs` turns that into what an agent applies in its
REA (Ghidra) session:

    node tools/rea-games/il2cpp-names.mjs script.json out/ --match 'Ad|Revive|Difficulty|Score'

Then, in REA: `open_binary` on `libil2cpp.so`, `binary_overview` (check
`image_base` is 0x100000, or rerun with `--base`), and `set_addresses_names`
with each `out/names-NNN.json`. `out/index.tsv` lists every selected method with
its signature, for grep. Names last only for the REA session.

Test: `node tools/rea-games/test.mjs` (needs gcc, nm).

## Big binaries: Ghidra headless instead of REA

A real game's `libil2cpp.so` is tens of MB. Ghidra's first full analysis of one
takes far longer than REA's 60-second tool timeout, so REA calls on it time out.
`ApplyNamesDecompile.java` skips the full analysis: import with `-noanalysis`,
create and name only the functions in the batches, decompile the ones asked for.

    analyzeHeadless /tmp/proj p -import libil2cpp.so -noanalysis -deleteProject \
      -scriptPath tools/rea-games -postScript ApplyNamesDecompile.java out/ 'gameManager$$Start'

Calls to other named functions show by name; calls to unnamed ones stay
`func_0x...` (add them with a wider `--match`). Field offsets are in
Il2CppDumper's `dump.cs` (`// 0x8c` after each field).

Checked 2026-11-05 on Carparim (open-source Unity game, IL2CPP arm64 release
APK, source on GitHub): the dump has all 48 classes and methods of its scripts
(the 49th is commented out in the source), and the decompile of
`gameManager$$SonucuKontrolEt` matches the C# line for line (field offsets
from the dump, +20 points, calls by name). About 2 minutes end to end.

## Mono builds

A Mono build ships the game's code as ordinary .NET assemblies, so ILSpy reads it
straight back to C# with the real names; no IL2CPP step, no Ghidra.

    unzip game.apk 'assets/bin/Data/Managed/*' -d x
    /opt/rea-tools/ilspy/ilspycmd -p -o decomp/ x/assets/bin/Data/Managed/Assembly-CSharp.dll

Checked 2026-11-06 on Kailius 1.0 (open-source Unity platformer, Mono Android
release): `check_mono_decomp.py` found all 182 types and methods of its source
in ILSpy's output (it reports the 3 missing when a decompiled file is removed),
and method bodies read back as written, minus comments.

## Java and Kotlin apps

    /opt/rea-tools/x/jadx/1.5.6/libexec/bin/jadx -d out/ --no-res -j 4 game.apk

Output is Java source in `out/sources/`, one file per class at its package path.
Most release builds go through R8, which shrinks and can rename: where the app's
rules keep names, they come through; R8 still removes unused methods and copies
constants and small methods into their callers, so those are gone from the output.
Renamed classes land in short names (`a.b.c`) or JADX's `defpackage/`.

Checked 2026-11-30 on Shattered Pixel Dungeon 4.0.3 (F-Droid's build from the
v4.0.3 tag, R8 on, names kept by its rules): JADX finished in about a minute
(12 of ~1,700 classes with decompile errors); `check_java_decomp.py` found all
2,077 classes and 9,902 of 10,004 methods of the source. The 102 misses were
R8's: `Assets.java` (256 constants, inlined, class removed), desktop-only
methods (`SPDSettings.windowMaximized`), and methods called once and inlined
(`CursedWand.randomRareEffect`).

F-Droid is a good source of test apps: it builds every app from published
source (`f-droid.org/repo/index-v2.json` gives each app's source URL and APK file
name; download `https://f-droid.org/repo/<file name>`). Unity games are not on
it (Unity is not an open toolchain).

## Renamed builds (in progress)

`dex_classes.py game.apk [package]` lists an APK's classes and the share that look
renamed (one- or two-letter names), without decompiling. Run on 40 small F-Droid
games (2026-11-30): most have 60-96% renamed classes overall; R8 moves an app's
renamed classes out of its package (Twist Cubee's `app.twistcubee` classes became
`o.a`, `j.h`, ...), so pass no package to see them. Kept by name: what the manifest
and layouts reference (activities, custom views).

Test case: Twist Cubee (F-Droid build 4, `io.github.zk_haunt.twistcubee_4.apk`;
Kotlin source at github.com/zk-haunt/Twist-cubee): 120 classes, 116 renamed. Nothing
in it gives names back: no Kotlin metadata, no data-class `toString` strings, no
source-file names. What survives: strings (theme names such as "AMOLED black",
Kotlin's own error messages), Android API calls, and structure.

Plan: (1) ground truth: build the app from source with R8 here, so its
`mapping.txt` says what every renamed name was; (2) library classes (Kotlin's
standard library, AndroidX): match them against the real library jars by
structure; (3) app classes: name them from what they do (strings, API calls,
callers), the way an analyst would; (4) write the names as a mapping file JADX
reads (`--mappings-path`, Tiny v2 or Enigma format), so the decompiled output
uses them; (5) score steps 2-3 against step 1. First check for an existing open
tool for 2 and 3.

Found (2026-11-30): JEB's open-source androsig plugin does library matching but
needs JEB (paid); cutlass (strlght/cutlass) applies R8-undo heuristics; RenameAPK
and ClassNameDeobfuscator are partial; LibID and MatchScope are research tools.
None is a drop-in.

Answer key (2026-12-01): the game builds reproducibly, so building F-Droid's source
tarball here (Gradle 8.14.6, Android SDK 36, `/opt/android-sdk`) gave a
`classes.dex` byte-identical to F-Droid's (same SHA-256), and the build's
`mapping.txt` is the exact list of original names. `score_mapping.py mapping.txt
guesses.json` scores any attempt against it. 134 classes were renamed (18 more
deleted): the game's 55 (packages `a`-`h`), the rest Kotlin's standard library.

**`align_classes.py`: library names by order.** R8 hands out short names in order:
packages get letters in the order of their original names, and classes within a
package in the order of their type descriptors (`b.a` GameSave, `b.b` Palettes,
`b.c` Settings; `Function1;` sorts after `Function19;`). So a renamed library
package is an in-order subset of the real package. The tool reads both sides from
Dalvik bytecode (the library converted with `d8`), fingerprints each class
(interface/enum/abstract, framework supertypes and interfaces, field types,
method shapes with primitive types, method names R8 can't change such as `size`
or `iterator`, framework calls, strings, depth in an inheritance chain), and lines
packages and classes up in order by dynamic programming, scoring how much of each
renamed class the library class explains (R8 only removes and inlines). Output: a
Tiny v2 mapping JADX applies (`--mappings-path`).

    d8 --release --min-api 24 --no-desugaring --output ref/ kotlin-stdlib-2.3.21.jar
    python3 -I align_classes.py game.apk ref/classes.dex --out names.tiny --json names.json \
        --gap 0.002 --pkg-min 0.05 --min 0.5
    jadx -d out/ --mappings-path names.tiny game.apk

Twist Cubee, against the answer key: 48 classes named, 33 right (69%), none of the
game's own classes given a library name. Of the 15 wrong, 7 are one shift in
`kotlin.jvm.functions`: R8 deleted `Function2` and left the other function
interfaces empty, so nothing tells them apart and the alignment skipped `Function9`
instead. Steps that got it there: containment instead of overlap (25% -> 51%),
annotation types out of the reference, a small cost for unpaired library classes
so a 22-class package fits a 24-class package over a 100-class one, primitive
types and field types kept in fingerprints, inheritance depth (-> 69%). Matching
by strings alone (the first try) scored 25% precision, 1% recall: R8 inlines
library code, strings included, into its callers.

Not yet: naming the game's own classes (no reference exists; that is analyst
work: strings, API calls, callers), a confidence mark for ties like the function
interfaces, other libraries (AndroidX), more test apps.

## Checking against source

When a game's source is published, `check_il2cpp_dump.py`,
`check_mono_decomp.py` and `check_java_decomp.py` compare the recovered names
with it.

