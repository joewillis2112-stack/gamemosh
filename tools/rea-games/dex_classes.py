# Lists the classes in an APK's dex files and how many look renamed by R8/ProGuard
# (simple names of one or two lowercase letters, like a.b.c or com.x.y.ab).
# Reads the dex format directly; no decompiling.
# Usage: python3 -I dex_classes.py game.apk [package-prefix]
import struct, sys, zipfile, re

def uleb(b, i):
    r = s = 0
    while True:
        x = b[i]; i += 1
        r |= (x & 0x7f) << s; s += 7
        if x < 0x80: return r, i

def classes(dex):
    sid_n, sid_off, tid_n, tid_off = struct.unpack_from('<4I', dex, 0x38)
    cd_n, cd_off = struct.unpack_from('<2I', dex, 0x60)
    def string(k):
        off = struct.unpack_from('<I', dex, sid_off + 4 * k)[0]
        _, i = uleb(dex, off)
        return dex[i:dex.index(b'\0', i)].decode('utf-8', 'replace')
    for c in range(cd_n):
        tidx = struct.unpack_from('<I', dex, cd_off + 32 * c)[0]
        desc = string(struct.unpack_from('<I', dex, tid_off + 4 * tidx)[0])
        yield desc[1:-1].replace('/', '.')

apk = sys.argv[1]
prefix = sys.argv[2] if len(sys.argv) > 2 else ''
names = []
with zipfile.ZipFile(apk) as z:
    for n in z.namelist():
        if re.fullmatch(r'classes\d*\.dex', n):
            names += list(classes(z.read(n)))
own = [n for n in names if n.startswith(prefix)] if prefix else names
short = [n for n in own if re.fullmatch(r'[a-z]{1,2}(\$.*)?', n.split('.')[-1].split('$')[0])]
print(f'{len(names)} classes; {len(own)} under "{prefix}"; renamed-looking: {len(short)} ({100 * len(short) // max(1, len(own))}%)')
for n in short[:8]: print('  ', n)
